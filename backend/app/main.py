from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from app.api.routes import api
from app.api.sessions import handle_session_socket
from app.core.config import allowed_cors_origins, settings
from app.core.observability import RequestObservabilityMiddleware, metrics
from app.db.session import SessionLocal, engine
from app.realtime.manager import manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await manager.start()
        yield
    finally:
        await manager.stop()
        engine.dispose()


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description="Platform-owned multi-tenant live trivia platform",
    lifespan=lifespan,
)
app.add_middleware(RequestObservabilityMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api, prefix="/api/v1")


@app.websocket("/ws/v1/sessions/{session_id}")
async def session_socket_root(
    websocket: WebSocket,
    session_id: str,
    ticket: str | None = None,
    participant_token: str | None = None,
    since_seq: int = 0,
):
    await handle_session_socket(websocket, session_id, ticket=ticket, participant_token=participant_token, since_seq=since_seq)


@app.get("/")
def root():
    return {"name": settings.app_name, "status": "running"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/health/ready")
async def readiness():
    db = SessionLocal()
    db_ok = False
    redis_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except SQLAlchemyError:
        db_ok = False
    finally:
        db.close()
    try:
        redis_ok = bool(await manager.redis.ping())
    except Exception:
        redis_ok = False
    if not db_ok:
        metrics.inc("readiness_database_errors")
    if not redis_ok:
        metrics.inc("readiness_redis_errors")
    if not db_ok or (settings.environment.lower() == "production" and not redis_ok):
        raise HTTPException(503, {"database": db_ok, "redis": redis_ok})
    return {"status": "ready", "database": db_ok, "redis": redis_ok}


@app.get("/metrics")
def get_metrics():
    return metrics.snapshot()
