# API Specification

All REST routes are under `/api/v1`.

## Health & Observability
- `GET /`
- `GET /health`
- `GET /health/ready` (verifies database and Redis connectivity)
- `GET /metrics` (in-process HTTP, session, answer, and WebSocket counters)

## Authentication
- `POST /auth/login` (returns access token, refresh token, user, and organizations)
- `POST /auth/platform/login` (returns platform access and refresh tokens)
- `POST /auth/refresh` (rotates refresh token with reuse detection)
- `POST /auth/logout` (revokes refresh token)
- `POST /auth/password-reset/request`
- `POST /auth/password-reset/confirm`
- `GET /auth/me` (current user and active organization memberships)

## Organization Onboarding & Team Management
- `POST /organizations/register`
- `GET /organizations/{organization_id}/me`
- `GET /organizations/{organization_id}/members`
- `POST /organizations/{organization_id}/members`
- `PATCH /organizations/{organization_id}/members/{membership_id}`
- `DELETE /organizations/{organization_id}/members/{membership_id}`
- `GET /organizations/{organization_id}/audit-logs`

## Platform Administration
- `GET /platform/organizations`
- `POST /platform/organizations/{organization_id}/approve`
- `POST /platform/organizations/{organization_id}/suspend`
- `GET /platform/audit-logs`

## Competitions
- `POST /organizations/{organization_id}/competitions` (supports `scoring_config`)
- `GET /organizations/{organization_id}/competitions`
- `GET /organizations/{organization_id}/competitions/{competition_id}`
- `PATCH /organizations/{organization_id}/competitions/{competition_id}`
- `DELETE /organizations/{organization_id}/competitions/{competition_id}`
- `POST /organizations/{organization_id}/competitions/{competition_id}/publish`
- `POST /organizations/{organization_id}/competitions/{competition_id}/questions`
- `PATCH /organizations/{organization_id}/competitions/{competition_id}/questions/reorder`
- `DELETE /organizations/{organization_id}/competitions/{competition_id}/questions/{competition_question_id}`
- `GET /organizations/{organization_id}/competitions/{competition_id}/sessions`

## Questions
- `POST /organizations/{organization_id}/questions`
- `GET /organizations/{organization_id}/questions` (supports `category`, `difficulty`, `search`, `limit`, `offset`)
- `PATCH /organizations/{organization_id}/questions/{question_id}`
- `DELETE /organizations/{organization_id}/questions/{question_id}`

## AI Question Generation
- `GET /ai/providers` (non-secret active provider status, mock flag, and extraction/generation limits)
- `GET /ai/usage` (organization-scoped AI generation usage summary and logs)
- `POST /ai/generations` (accepts JSON `source_text` or `multipart/form-data` `.pdf`/`.txt`/`.md` upload; rate-limited; generates `pending` drafts)
- `GET /ai/generations` (lists recent generation jobs for the organization)
- `GET /ai/generations/{generation_id}` (job details with drafts)
- `GET /ai/generations/{generation_id}/drafts` (drafts list with optional `review_status` filter)
- `PATCH /ai/drafts/{draft_id}` (inline edit and validation; restores `rejected` drafts to `pending`)
- `POST /ai/drafts/{draft_id}/approve` (validates and persists `Question` + 4 `QuestionOption`s; optionally attaches `CompetitionQuestion` without publishing)
- `POST /ai/drafts/{draft_id}/reject`
- `POST /ai/generations/{generation_id}/approve-all` (batch-approves eligible `pending` drafts into the question bank and optional competition)

## Participants
- `GET /public/competitions/{competition_code}`
- `POST /public/competitions/{competition_code}/register`

## Sessions
- `POST /sessions/competitions/{competition_id}/create?organization_id=...`
- `POST /sessions/{session_id}/start`
- `POST /sessions/{session_id}/pause`
- `POST /sessions/{session_id}/resume`
- `POST /sessions/{session_id}/end`
- `POST /sessions/{session_id}/advance` (close/reveal current question and release next)
- `GET /sessions/{session_id}/state`
- `GET /sessions/{session_id}/participants`
- `GET /sessions/{session_id}/question` (requires participant or organization member auth)
- `POST /sessions/{session_id}/answer`
- `GET /sessions/{session_id}/my-answers`
- `GET /sessions/{session_id}/leaderboard`
- `GET /sessions/{session_id}/results` (completed sessions only)
- `POST /sessions/{session_id}/ws-ticket` (short-lived ticket for `participant`, `host`, or `spectator`)

## WebSocket
- `WS /ws/v1/sessions/{session_id}` (and alias `WS /api/v1/ws/v1/sessions/{session_id}`)
- Query parameters: `ticket` (recommended) or `participant_token`, plus optional `since_seq` for reconnect replay.
- Broadcast events: `connected`, `session.started`, `session.paused`, `session.resumed`, `question.released`, `answer.revealed`, `competition.completed`.
