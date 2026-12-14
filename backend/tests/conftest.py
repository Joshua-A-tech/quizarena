import os

os.environ["DATABASE_URL"] = "sqlite:///./test_quizarena.db"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-characters"
os.environ["AUTO_ADVANCE_ENABLED"] = "false"

import pytest
from fastapi.testclient import TestClient
from app.core.rate_limit import limiter
from app.db.base import Base
from app.db.session import engine
from app.main import app


@pytest.fixture(autouse=True)
def clean_db():
    limiter.reset()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c
