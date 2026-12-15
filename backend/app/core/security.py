import hashlib
import secrets
from datetime import datetime, timedelta, timezone
import jwt
from pwdlib import PasswordHash
from app.core.config import settings

password_hash = PasswordHash.recommended()
ALGORITHM = "HS256"


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return password_hash.verify(password, hashed)


def create_access_token(subject: str, token_type: str = "admin", expires_minutes: int | None = None) -> str:
    now = datetime.now(timezone.utc)
    ttl = expires_minutes if expires_minutes is not None else settings.access_token_expire_minutes
    payload = {
        "sub": subject,
        "type": token_type,
        "iss": "quizarena",
        "aud": token_type,
        "iat": now,
        "exp": now + timedelta(minutes=ttl),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def create_ws_ticket(
    session_id: str,
    organization_id: str,
    actor_type: str,
    actor_id: str,
    display_name: str | None = None,
) -> str:
    """Issue a short-lived signed WebSocket ticket scoped to a single session and actor."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": actor_id,
        "type": "ws_ticket",
        "session_id": session_id,
        "organization_id": organization_id,
        "actor_type": actor_type,
        "display_name": display_name,
        "iss": "quizarena",
        "aud": "ws_ticket",
        "jti": secrets.token_hex(12),
        "iat": now,
        "exp": now + timedelta(seconds=settings.ws_ticket_expire_seconds),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(
        token,
        settings.secret_key,
        algorithms=[ALGORITHM],
        issuer="quizarena",
        options={"verify_aud": False},
    )


def new_participant_token() -> str:
    return secrets.token_urlsafe(40)


def new_opaque_token(nbytes: int = 36) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
