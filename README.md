# QuizArena

A platform-owned, multi-tenant real-time trivia MVP built with FastAPI, SQLAlchemy, PostgreSQL, Redis, React and Vite.

## Included
- Platform superadmin bootstrap and organization management
- Organization registration, membership and roles
- Tenant-scoped competitions and question bank
- Guest participant registration with scoped bearer tokens
- Live competition sessions, question advancement/reveal and WebSocket event delivery
- Server-side answer validation and hybrid scoring
- Leaderboard and results endpoints
- PostgreSQL schema, Alembic migration setup, Docker Compose
- Backend tests and implementation/security documentation

## Quick start (Docker)
1. Copy `.env.example` to `.env` and change all secrets.
2. Start services: `docker compose up --build`
3. API: http://localhost:8000/docs
4. Frontend: http://localhost:5173

The backend applies Alembic migrations at startup in development. Bootstrap a platform administrator:
```bash
docker compose exec backend python -m app.scripts.bootstrap_admin
```
Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in `.env` first.

## Local development
Backend:
```bash
cd backend
python -m venv .venv
# Windows Git Bash: source .venv/Scripts/activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```
Frontend:
```bash
cd frontend
npm install
npm run dev
```n
For local backend development, set `DATABASE_URL` and `REDIS_URL` in `backend/.env` or export them in your shell. The root `.env` is used by Docker Compose.

## MVP limitations
This is a functional development MVP, not a verified 10,000-concurrent-user production deployment. WebSocket broadcasting uses an in-process connection manager; Redis is included for infrastructure readiness but distributed fan-out, durable outbox workers, robust reconnect replay, payment processing, email delivery and production observability require further implementation and load/security testing. Do not expose the development deployment publicly without hardening.

See `docs/` for architecture, database, API, security, testing and deployment details.
