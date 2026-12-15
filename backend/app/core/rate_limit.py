import asyncio
import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import HTTPException, Request
from redis import Redis as SyncRedis
from redis.asyncio import Redis
from redis.exceptions import RedisError
from app.core.config import settings
from app.core.observability import logger, metrics


class RateLimiter:
    """Sliding-window rate limiter backed by Redis with an in-memory fallback."""

    def __init__(self):
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()
        self._redis_by_loop: dict[int, Redis] = {}

    def _get_redis(self) -> Redis | None:
        if settings.environment.lower() != "production":
            try:
                from urllib.parse import urlsplit
                hostname = (urlsplit(settings.redis_url).hostname or "").lower()
            except Exception:
                hostname = ""
            if hostname in {"localhost", "127.0.0.1", "::1"}:
                return None
        try:
            loop_id = id(asyncio.get_running_loop())
        except RuntimeError:
            return None
        client = self._redis_by_loop.get(loop_id)
        if client is None:
            try:
                client = Redis.from_url(
                    settings.redis_url,
                    decode_responses=True,
                    socket_connect_timeout=3.0,
                    socket_timeout=2.0,
                )
                self._redis_by_loop[loop_id] = client
            except Exception:
                return None
        return client

    def reset(self):
        with self._lock:
            self._buckets.clear()
        try:
            sync_redis = SyncRedis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=0.2, socket_timeout=0.2)
            keys = sync_redis.keys("quizarena:rl:*")
            if keys:
                sync_redis.delete(*keys)
            sync_redis.close()
        except Exception:
            pass

    async def check(self, key: str, limit: int, window_seconds: int = 60):
        if not settings.rate_limit_enabled:
            return
        now = time.time()
        redis = self._get_redis()
        if redis is not None:
            try:
                rkey = f"quizarena:rl:{key}"
                pipe = redis.pipeline()
                pipe.incr(rkey)
                pipe.expire(rkey, window_seconds, nx=True)
                count, _ = await pipe.execute()
                if int(count) > limit:
                    raise HTTPException(429, "Rate limit exceeded; please try again shortly")
                return
            except HTTPException:
                raise
            except (RedisError, OSError, RuntimeError) as exc:
                metrics.inc("rate_limit_redis_errors")
                logger.warning("Redis-backed rate limiting failed: %s", type(exc).__name__)
                if settings.environment.lower() == "production":
                    raise HTTPException(503, "Rate limiting service is unavailable")

        with self._lock:
            q = self._buckets[key]
            cutoff = now - window_seconds
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                raise HTTPException(429, "Rate limit exceeded; please try again shortly")
            q.append(now)


limiter = RateLimiter()


def rate_limit(bucket: str, max_requests: int, window_seconds: int = 60):
    async def dependency(request: Request):
        client_host = request.client.host if request.client else "unknown"
        await limiter.check(f"{bucket}:{client_host}", max_requests, window_seconds)

    return dependency
