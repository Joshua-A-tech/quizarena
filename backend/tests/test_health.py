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
