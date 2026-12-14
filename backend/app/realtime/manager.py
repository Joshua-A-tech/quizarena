from collections import defaultdict
from fastapi import WebSocket
import asyncio
import json
import uuid
from redis.asyncio import Redis
from redis.exceptions import RedisError
from app.core.config import settings

class ConnectionManager:
    def __init__(self):
        self.connections: dict[str, set[WebSocket]] = defaultdict(set)
        self.lock = asyncio.Lock()
        self.redis = Redis.from_url(settings.redis_url, decode_responses=True)
        self.listener_task = None
        self.instance_id = str(uuid.uuid4())

    async def start(self):
        if self.listener_task:
            return
        self.listener_task = asyncio.create_task(self.listen())

    async def stop(self):
        if self.listener_task:
            self.listener_task.cancel()
            try:
                await self.listener_task
            except asyncio.CancelledError:
                pass
        await self.redis.aclose()

    async def listen(self):
        pubsub = self.redis.pubsub()
        await pubsub.subscribe("quizarena:session-events")
        try:
            async for message in pubsub.listen():
                if message["type"] != "message":
                    continue
                payload = json.loads(message["data"])
                if payload["source"] != self.instance_id:
                    await self.deliver(payload["session_id"], payload["event"])
        finally:
            await pubsub.unsubscribe("quizarena:session-events")
            await pubsub.aclose()

    async def connect(self, session_id: str, websocket: WebSocket):
        await websocket.accept()
        async with self.lock:
            self.connections[session_id].add(websocket)

    async def disconnect(self, session_id: str, websocket: WebSocket):
        async with self.lock:
            self.connections[session_id].discard(websocket)

    async def broadcast(self, session_id: str, event: dict):
        await self.deliver(session_id, event)
        try:
            await self.redis.publish(
                "quizarena:session-events",
                json.dumps({"session_id": session_id, "event": event, "source": self.instance_id}),
            )
        except RedisError:
            pass

    async def deliver(self, session_id: str, event: dict):
        async with self.lock:
            targets = list(self.connections[session_id])
        stale = []
        for ws in targets:
            try:
                await ws.send_json(event)
            except Exception:
                stale.append(ws)
        for ws in stale:
            await self.disconnect(session_id, ws)

manager = ConnectionManager()
