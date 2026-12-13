# Database Design

## Tenant model
Shared PostgreSQL database and shared schema. Tenant-owned tables carry `organization_id`. API services scope every tenant query to an authenticated membership. Organization registration creates an owner membership.

## Core entities
- `platform_users`: central platform operators
- `organizations`: tenant records
- `users`: organization identities
- `organization_memberships`: user-to-organization role
- `competitions`: organization-owned competition definitions
- `questions` and `question_options`: reusable question bank
- `competition_questions`: ordered question assignment
- `competition_sessions`: an execution/run
- `participants`: guest identities scoped to a competition
- `participant_answers`: submitted answers
- `participant_scores`: session aggregates

## Important integrity rules
- Organization slug unique.
- Competition code unique within organization.
- Membership unique per organization/user.
- Participant display name unique per competition (MVP case-sensitive database constraint; API performs case-insensitive check).
- One answer per participant/session/question.
- Score aggregate unique per session/participant.

## Production hardening
Add tenant-aware composite foreign keys across all tenant-owned relationships. Enable and test PostgreSQL RLS on all tenant-owned tables, with transaction-local tenant context and a non-BYPASSRLS application role. Add immutable question snapshots, score event ledger, outbox events, refresh-token records and audit trails before production.
