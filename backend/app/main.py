from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.routes import api
from app.realtime.manager import manager

@asynccontextmanager
async def lifespan(app: FastAPI):
    await manager.start()
    try:
        yield
    finally:
        await manager.stop()

app = FastAPI(title=settings.app_name, version="0.1.0",
              description="Platform-owned multi-tenant live trivia platform",
              lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api, prefix="/api/v1")

@app.get("/")
def root():
    return {"name": settings.app_name, "status": "running"}

@app.get("/health")
def health():
    return {"status": "healthy"}
