import os
os.environ["DATABASE_URL"] = "sqlite:///./test_quizarena.db"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-characters"
import pytest
from fastapi.testclient import TestClient
from app.db.base import Base
from app.db.session import engine
from app.main import app

@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)

@pytest.fixture
def client():
    return TestClient(app)
