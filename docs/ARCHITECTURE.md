# QuizArena Architecture

## Deployment and ownership
QuizArena is centrally owned platform software. One application deployment serves multiple organizations. The platform operator manages organizations and platform users; organization members manage their own workspace.

## Components
- React/Vite browser application (workspace, AI question generator, player arena, spectator view)
- FastAPI REST API, WebSocket endpoint, and background auto-advance scheduler
- Pluggable AI Question Generation subsystem (`backend/app/ai/`) with document extraction (`.pdf`, `.txt`, `.md`), provider registry (`mock`, `gemini`, `openai_compatible`, `anthropic`), and staging draft review queue
- PostgreSQL authoritative persistence with Alembic migrations and RLS policies
- Redis for cross-instance WebSocket pub/sub event fan-out and distributed rate limiting

## Architectural style
A modular monolith is used. Domain logic is separated into API routers (`auth`, `orgs`, `competitions`, `sessions`, `ai`), services (`scoring`, `sessions`, `audit`), AI module (`ai/`), models, realtime manager, and core security/observability modules.

## Real-time flow
1. An authorized organization member creates questions and a competition (with optional `scoring_config`), attaches/orders questions, and publishes it.
2. Creating or starting a session freezes immutable `SessionQuestionSnapshot` records so question bank edits never affect active or completed sessions.
3. Clients obtain a short-lived signed WebSocket ticket (`POST /sessions/{id}/ws-ticket`) as participant, host, or spectator and connect to `WS /ws/v1/sessions/{id}`.
4. `start` and `advance` (manual or automatic deadline scheduler when `auto_advance=true`) persist monotonic `SessionEvent` rows and broadcast over local sockets + Redis pub/sub (`quizarena:session-events`). Reconnecting clients pass `since_seq` to replay missed events.
5. Participants submit answers using scoped participant tokens; the server validates deadlines, writes `ParticipantAnswer` + `ScoreEvent` ledger rows, and updates `ParticipantScore`.
