# API Specification (MVP)

All REST routes are under `/api/v1`.

## Authentication
- `POST /auth/login`
- `POST /auth/platform/login`

## Organization onboarding
- `POST /organizations/register`
- `GET /organizations/{organization_id}/me`

## Platform administration
- `GET /platform/organizations`
- `POST /platform/organizations/{organization_id}/approve`
- `POST /platform/organizations/{organization_id}/suspend`

## Competitions
- `POST /organizations/{organization_id}/competitions`
- `GET /organizations/{organization_id}/competitions`
- `GET /organizations/{organization_id}/competitions/{competition_id}`
- `POST /organizations/{organization_id}/competitions/{competition_id}/publish`
- `POST /organizations/{organization_id}/competitions/{competition_id}/questions`

## Questions
- `POST /organizations/{organization_id}/questions`
- `GET /organizations/{organization_id}/questions`

## Participants
- `GET /public/competitions/{competition_code}`
- `POST /public/competitions/{competition_code}/register`

## Sessions
- `POST /sessions/competitions/{competition_id}/create?organization_id=...`
- `POST /sessions/{session_id}/start`
- `GET /sessions/{session_id}/question`
- `POST /sessions/{session_id}/answer?participant_token=...`
- `POST /sessions/{session_id}/advance` (close/reveal current question and release next)
- `GET /sessions/{session_id}/leaderboard`
- `GET /sessions/{session_id}/results` (completed sessions only)

## WebSocket
- `WS /ws/v1/sessions/{session_id}`

The MVP WebSocket currently supports connection acknowledgement and connection lifecycle only. Production participant authorization, event broadcast, ticket-based authentication and distributed fan-out remain required.
