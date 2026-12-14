from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.core.config import settings, sqlalchemy_database_url

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine_options = {}
if not settings.database_url.startswith("sqlite"):
    engine_options.update(pool_size=5, max_overflow=5, pool_recycle=1800)
engine = create_engine(
    sqlalchemy_database_url(),
    pool_pre_ping=True,
    connect_args=connect_args,
    **engine_options,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
