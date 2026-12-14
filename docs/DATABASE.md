# Database Design

## Tenant model
Shared PostgreSQL database and shared schema. Tenant-owned tables carry `organization_id`, composite tenant-aware foreign keys referencing `(organization_id, id)` on parent tables, and PostgreSQL Row-Level Security (RLS) policies configured in migration `0002_hardening_and_features` using transaction-local `app.current_organization_id`.

## Core entities
- `platform_users`: central platform operators
- `organizations`: tenant records
- `users`: organization identities
- `organization_memberships`: user-to-organization role (`owner`, `admin`, `editor`, `viewer`)
- `refresh_tokens` and `password_reset_tokens`: auth lifecycle and token rotation/revocation
- `competitions`: organization-owned competition definitions and `scoring_config`
- `questions` and `question_options`: reusable question bank
- `competition_questions`: ordered question assignment
- `competition_sessions`: live/paused/completed competition execution runs with `event_seq` and `auto_advance`
- `session_questions`: immutable per-session question and option snapshots
- `participants`: guest identities scoped to a competition
- `participant_answers`: submitted answers
- `participant_scores` and `score_events`: session aggregates and immutable per-answer scoring ledger
- `session_events`: monotonic per-session event log for WebSocket reconnect replay
- `audit_logs`: platform and tenant audit trail
- `ai_generation_jobs`: AI question generation job metadata, provider/model, mock indicator, and token/duration metrics
- `ai_generation_drafts`: staging review queue (`pending`, `approved`, `rejected`) before persistence into `questions`
- `ai_usage_logs`: organization-scoped AI usage tracking with composite tenant-aware foreign keys and RLS (`0003_ai_question_generation`)

## Production operations note
Ensure the PostgreSQL application role in production does NOT have `BYPASSRLS` so RLS policies are enforced at the database layer.
