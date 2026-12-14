import pytest
from app.core.config import settings, sqlalchemy_database_url


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_production_database_url_uses_psycopg_and_tls(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "database_url", "postgresql://user:pass@db.internal/quizarena")

    assert sqlalchemy_database_url() == (
        "postgresql+psycopg://user:pass@db.internal/quizarena?sslmode=require"
    )


def test_neon_migrations_use_direct_connection(monkeypatch):
    monkeypatch.setattr(settings, "database_url", "postgresql://user:pass@ep-example-pooler.us.neon.tech/db")
    monkeypatch.setattr(settings, "database_url_unpooled", "postgresql://user:pass@ep-example.us.neon.tech/db")
    monkeypatch.setattr(settings, "environment", "production")

    assert sqlalchemy_database_url(for_migrations=True) == (
        "postgresql+psycopg://user:pass@ep-example.us.neon.tech/db?sslmode=require"
    )


def test_neon_migrations_reject_pooled_only_connection(monkeypatch):
    monkeypatch.setattr(settings, "database_url", "postgresql://user:pass@ep-example-pooler.us.neon.tech/db")
    monkeypatch.setattr(settings, "database_url_unpooled", "")

    with pytest.raises(ValueError, match="DATABASE_URL_UNPOOLED"):
        sqlalchemy_database_url(for_migrations=True)
