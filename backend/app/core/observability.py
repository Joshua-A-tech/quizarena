import json
import logging
import time
import uuid
from collections import Counter
from threading import Lock
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger("quizarena")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)


class MetricsRegistry:
    """Thread-safe in-process metrics counters for observability."""

    def __init__(self):
        self._counters: Counter[str] = Counter()
        self._lock = Lock()

    def inc(self, name: str, amount: int = 1):
        with self._lock:
            self._counters[name] += amount

    def snapshot(self) -> dict[str, int]:
        with self._lock:
            return dict(self._counters)


metrics = MetricsRegistry()


class RequestObservabilityMiddleware(BaseHTTPMiddleware):
    """Attaches X-Request-ID, logs structured request telemetry, and updates counters."""

    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        metrics.inc("http_requests_total")
        metrics.inc(f"http_status_{response.status_code}")
        logger.info(
            json.dumps(
                {
                    "event": "http.request",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
        return response
