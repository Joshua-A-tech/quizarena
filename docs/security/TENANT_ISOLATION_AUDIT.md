# Tenant Isolation Audit

## Scope

This audit evaluates organization A against organization B across administrator APIs, public participant resources, AI jobs/drafts, session resources, uploads, and WebSockets.

## Isolation Design

The application uses:

- Organization IDs as tenant keys on tenant-owned tables.
- Server-side membership resolution from `organization_memberships`.
- Route-level `organization_id` plus membership checks.
- Composite tenant foreign keys for competitions, questions, sessions, answers, scores, AI, and events.
- PostgreSQL RLS policies created in migrations `0002_hardening_and_features` and `0003_ai_question_generation`.

`set_tenant_context()` sets transaction-local PostgreSQL configuration. On SQLite it is intentionally a no-op.

## Route-Level Findings

| Area | Evidence | Result |
|---|---|---|
| Competitions/questions | `backend/app/api/competitions.py` filters competition/question IDs by `organization_id` | Generally isolated |
| Sessions | `backend/app/api/sessions.py` resolves session then calls membership checks and rechecks participant competition/organization | Generally isolated |
| Members | `backend/app/api/orgs.py` scopes membership IDs to the organization | Generally isolated; role assignment needs owner-only restriction |
| AI jobs/drafts | `backend/app/api/ai.py` verifies job/draft organization and active membership | Generally isolated |
| Platform APIs | `backend/app/api/orgs.py` requires platform token and clears tenant context | Separated by platform subject type |
| Public competitions | Public lookup is deliberately organization-independent by competition code | Organization isolation is provided by unguessable opaque usage policy and server data scoping |

## Direct Object Access Tests

Existing tests include organization and AI cross-tenant checks. Required additions:

- Competition, question, session, and uploaded document access with IDs from another tenant.
- AI job/draft/usage access with an explicit conflicting organization header.
- Member membership-ID access with another organization's ID.
- WebSocket ticket and replay access across two tenant sessions.
- Suspended organization mutation attempts.
- Concurrent duplicate answer submissions.

## Role Escalation Risk

`MemberInvite` and `MemberUpdate` accept `role="owner"`. The invite/update routes allow organization administrators to assign or promote owners. This requires an owner-only check for `owner` assignments.

## Suspended Organization Risk

Organization membership alone does not reject suspended organizations in competition and session mutation routes. Organization status must be checked centrally in `organization_membership()` or in every route.

## RLS Assessment

RLS is implemented for tenant-owned tables and AI tables, but no RLS policies cover:

- `organizations`
- `users`
- `organization_memberships`
- refresh/password reset tokens

RLS is an additional defense, not a replacement for route authorization. The application must use a PostgreSQL role that cannot bypass RLS and must set tenant context before every tenant-scoped query. Platform operations intentionally set bypass context.

## Required Remediation

1. Centralize active-organization checks in membership resolution.
2. Restrict owner-role assignment to active organization owners.
3. Set tenant context in participant and WebSocket database operations.
4. Add two-organization tests for every tenant-owned resource.
5. Verify RLS with a non-bypass PostgreSQL role.
