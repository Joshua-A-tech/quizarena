# QuizArena Architecture

## Deployment and ownership
QuizArena is centrally owned platform software. One application deployment serves multiple organizations. The platform operator manages organizations and platform users; organization members manage their own workspace.

## Components
- React/Vite browser application
- FastAPI REST API and WebSocket endpoint
- PostgreSQL authoritative persistence
- Redis infrastructure for future distributed coordination
- Alembic schema migrations

## Architectural style
A modular monolith is used for the MVP. Domain logic is separated into API, services, models and core modules. This avoids premature microservices while preserving future extraction boundaries.

## Real-time flow
1. An authorized organization member creates a competition and questions.
2. The competition is published.
3. A session is created and started.
4. The server sets a question start timestamp and deadline.
5. Participants submit answers using participant-scoped tokens.
6. The server validates the deadline and selected option, calculates score and persists answer/aggregate.
7. Clients can read the leaderboard.

## Scaling caveat
The included WebSocket manager is process-local. Production horizontal scaling requires shared connection/event fan-out, event replay, durable outbox processing, distributed scheduling and load testing. Redis is provisioned but not yet wired into the WebSocket manager.
