# QuizArena

A platform-owned, multi-tenant real-time trivia platform built with FastAPI, SQLAlchemy, Alembic, PostgreSQL, Redis, React, and Vite.

## Included
- Platform superadmin bootstrap, organization approval/suspension, and platform/tenant audit logs
- Organization registration, workspace auto-discovery, member management, and role-based permissions (`owner`, `admin`, `editor`, `viewer`)
- Refresh token rotation with reuse detection, logout revocation, and password reset flow
- Competition & question bank CRUD, reordering, search/filtering, customizable `scoring_config`, and immutable per-session question snapshots
- Guest participant registration with expiring scoped bearer tokens and spectator mode
- Browser-persistent participant reconnection by hashed, revocable recovery token
- Live competition sessions (`create`, `start`, `pause`, `resume`, `advance`, `end`, optional `auto_advance`), countdown timers, answer reveal feedback, and final results podium
- Ticket-authenticated WebSocket delivery with Redis pub/sub fan-out and `since_seq` reconnect replay
- Server-side answer validation, `ScoreEvent` ledger, hybrid scoring, rate limiting, composite tenant FKs, and PostgreSQL RLS migration
- Structured request logging, `/health/ready`, and `/metrics`

## Quick start (Docker)
1. Copy `.env.example` to `.env` and change all secrets.
2. Start services: `docker compose up --build`
3. API: http://localhost:8000/docs
4. Frontend: http://localhost:5173

Bootstrap a platform administrator:
```bash
docker compose exec backend python -m app.scripts.bootstrap_admin
```
Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in `.env` first.

## Local development
Backend:
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```
Frontend:

```bash
cd frontend
npm install
npm run dev
```

See `docs/` for architecture, database, API, security, testing, and deployment details.
