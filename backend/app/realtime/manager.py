import asyncio
import json
import uuid
from urllib.parse import urlsplit
from collections import defaultdict
from fastapi import WebSocket
from redis.asyncio import Redis
from redis.exceptions import RedisError
from app.core.config import settings
from app.core.observability import logger, metrics


class ConnectionManager:
    def __init__(self):
        self.connections: dict[str, set[WebSocket]] = defaultdict(set)
        self.lock = asyncio.Lock()
        self.redis: Redis | None = None
        self.listener_task = None
        self.scheduler_task = None
        self.instance_id = str(uuid.uuid4())

    def _new_redis(self) -> Redis:
        return Redis.from_url(settings.redis_url, decode_responses=True)

    async def start(self):
        if settings.environment.lower() != "production":
            hostname = (urlsplit(settings.redis_url).hostname or "").lower()
            if hostname in {"localhost", "127.0.0.1", "::1"}:
                self.redis = None
                return
        if self.redis is None:
            self.redis = self._new_redis()
        if settings.environment.lower() == "production":
            await self.redis.ping()
        if not self.listener_task:
            self.listener_task = asyncio.create_task(self._listen_loop())
        if settings.auto_advance_enabled and not self.scheduler_task:
            from app.services.sessions import auto_advance_loop
            self.scheduler_task = asyncio.create_task(auto_advance_loop())

    async def stop(self):
        for task_attr in ("scheduler_task", "listener_task"):
            task = getattr(self, task_attr)
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
                setattr(self, task_attr, None)
        if self.redis is not None:
            try:
                await self.redis.aclose()
            except Exception:
                pass
            self.redis = None

    async def _listen_loop(self):
        while True:
            if self.redis is None:
                return
            pubsub = self.redis.pubsub()
            try:
                await pubsub.subscribe("quizarena:session-events")
                async for message in pubsub.listen():
                    if message["type"] != "message":
                        continue
                    payload = json.loads(message["data"])
                    if payload["source"] != self.instance_id:
                        await self.deliver(payload["session_id"], payload["event"])
            except asyncio.CancelledError:
                raise
            except (RedisError, OSError, RuntimeError):
                await asyncio.sleep(2)
            finally:
                try:
                    await pubsub.unsubscribe("quizarena:session-events")
                    await pubsub.aclose()
                except Exception:
                    pass

    async def connect(self, session_id: str, websocket: WebSocket):
        await websocket.accept()
        async with self.lock:
            self.connections[session_id].add(websocket)
        metrics.inc("ws_connections_opened")

    async def disconnect(self, session_id: str, websocket: WebSocket):
        async with self.lock:
            if websocket in self.connections[session_id]:
                self.connections[session_id].discard(websocket)
                metrics.inc("ws_connections_closed")

    async def broadcast(self, session_id: str, event: dict):
        await self.deliver(session_id, event)
        if self.redis is None:
            return
        try:
            await self.redis.publish(
                "quizarena:session-events",
                json.dumps({"session_id": session_id, "event": event, "source": self.instance_id}),
            )
        except (RedisError, OSError, RuntimeError):
            metrics.inc("ws_redis_publish_errors")
            logger.exception("Failed to publish WebSocket event to Redis")

    async def deliver(self, session_id: str, event: dict):
        async with self.lock:
            targets = list(self.connections[session_id])
        stale = []
        for ws in targets:
            try:
                await ws.send_json(event)
                metrics.inc("ws_events_sent")
            except Exception:
                stale.append(ws)
        for ws in stale:
            await self.disconnect(session_id, ws)


manager = ConnectionManager()
