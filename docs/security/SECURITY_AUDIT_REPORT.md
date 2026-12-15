# QuizArena Security Audit Report

**Audit stage:** Repository architecture, implementation, configuration, remediation, and regression verification

**Audit date:** 2026-12-15

## 1. Executive Summary

QuizArena has a security-conscious baseline: Argon2 password hashing, refresh-token rotation, separate JWT/WebSocket token types, tenant-aware database foreign keys, PostgreSQL RLS policies, server-side scoring, AI draft review, and Redis-backed rate limiting are already implemented.

The controlled remediation pass added stronger organization suspension enforcement, owner-only owner-role management, issuer/audience JWT separation, organization-scoped WebSocket tickets, production API documentation/metrics restrictions, security headers, AI daily quotas, source-name limits, stronger password policy, and local-development Redis fallback behavior.

The complete backend suite now passes 27 tests. This is evidence of automated implementation correctness and tenant/scoring regressions, not a penetration test or production security certification.

## 2. Architecture Reviewed

- FastAPI backend under `backend/app`
- React/Vite frontend under `frontend/src`
- SQLAlchemy and Alembic with PostgreSQL production validation
- Redis for rate limiting and realtime event fan-out
- JWT, refresh, participant, reset, and WebSocket ticket authentication
- Gemini and optional provider integrations
- PDF/TXT/Markdown document extraction
- Render web, static, PostgreSQL/Redis deployment configuration

## 3. Threat Model

The threat model is documented in `docs/security/THREAT_MODEL.md`.

Key boundaries are the browser-to-API boundary, organization membership context, database RLS context, Redis event channel, WebSocket actor identity, external AI provider, and document parser.

## 4. Findings

### SEC-001 — Owner-role escalation

**Severity:** High

**Affected:** `backend/app/api/orgs.py`

**Evidence:** `MemberInvite` and `MemberUpdate` previously accepted `role="owner"` under administrator membership. The route could allow an organization administrator to assign owner privileges.

**Remediation:** Invites and updates now require the caller's membership role to be `owner` before owner assignments or owner role changes. Removal of an owner also requires owner membership.

**Status:** Fixed and covered by `test_admin_cannot_promote_members_to_owner`.

### SEC-002 — Suspended organization operations

**Severity:** High

**Affected:** Membership dependency and organization mutation routes

**Evidence:** Membership checks validated active membership but did not centrally validate organization status for every operation.

**Remediation:** `organization_membership()` now rejects inactive/suspended organizations; public competition lookup/registration also reject suspended organizations.

**Status:** Fixed and covered by `test_suspended_organization_cannot_mutate_competitions`.

### SEC-003 — JWT audience/type confusion

**Severity:** High

**Affected:** `backend/app/core/security.py`, `backend/app/core/dependencies.py`

**Evidence:** Access, platform, refresh, and WebSocket flows used token types, but access tokens lacked issuer/audience claims.

**Remediation:** Access/platform tokens now carry `iss="quizarena"` and `aud=token_type`; token dependencies validate issuer and audience. WebSocket tickets carry audience `ws_ticket` and organization context.

**Status:** Fixed. Additional tests for wrong token type and cross-context replay remain recommended.

### SEC-004 — WebSocket ticket lacked explicit organization

**Severity:** Critical

**Affected:** `backend/app/api/sessions.py`, `backend/app/core/security.py`

**Evidence:** Tickets were session-scoped but did not carry an explicit organization identifier.

**Remediation:** Tickets now include organization ID and are rejected unless the organization matches the session; socket database operations set tenant context.

**Status:** Fixed.

### SEC-005 — Browser token storage

**Severity:** High

**Affected:** `frontend/src/api.js`

**Evidence:** Access and refresh tokens are retained in `localStorage`, increasing script-based theft risk if XSS is introduced.

**Remediation:** No XSS sinks were found in the audited frontend. A cookie/CSRF architecture is the recommended long-term mitigation. This remains an architectural residual risk, not a claim of XSS.

**Status:** Documented; not replaced due to UX/API scope.

### SEC-006 — AI cost abuse

**Severity:** High

**Affected:** `backend/app/ai/service.py`

**Evidence:** Concurrent limits and rate limiting existed, but no rolling daily question budget was tracked.

**Remediation:** Added rolling 24-hour requested-question accounting against `AI_DAILY_QUESTION_LIMIT_PER_ORG`.

**Status:** Fixed.

### SEC-007 — Incomplete session transaction locking

**Severity:** High

**Affected:** `backend/app/services/sessions.py`

**Evidence:** Answer submissions used row locking for participant scores on PostgreSQL and unique constraints prevented duplicates. Session advancement lacked explicit session row locking.

**Remediation:** Added PostgreSQL `SELECT ... FOR UPDATE` session locking to advancement. Unique answer constraints remain the final duplicate-defense layer.

**Status:** Fixed and lifecycle/scoring suite passes.

### SEC-008 — Member password strength and reset-confirmation limits

**Severity:** Medium

**Affected:** `backend/app/schemas.py`, `backend/app/api/auth.py`

**Evidence:** Password minimum was only 10 characters and reset confirmation lacked a dedicated rate limit dependency.

**Remediation:** Raised registration/reset minimum to 12 and require at least three character classes. Reset confirmation now uses rate limiting.

**Status:** Fixed.

### SEC-009 — API documentation and metrics exposure

**Severity:** Medium

**Affected:** `backend/app/main.py`

**Evidence:** OpenAPI/docs and metrics were enabled in every environment.

**Remediation:** Production disables docs/OpenAPI/ReDoc and `/metrics` returns 404.

**Status:** Fixed.

### SEC-010 — Missing browser/CORS hardening

**Severity:** Medium

**Affected:** `backend/app/main.py`, `render.yaml`

**Evidence:** No security headers or CSP were explicitly configured.

**Remediation:** Added backend security headers and Render static-site headers; restricted CORS methods/headers and production frame protection.

**Status:** Fixed. CSP should receive deployment smoke testing in the actual Render environment.

### SEC-011 — Development Redis fallback

**Severity:** Medium

**Affected:** `backend/app/core/rate_limit.py`, `backend/app/realtime/manager.py`

**Evidence:** Localhost Redis connection attempts could delay auth/realtime requests.

**Remediation:** Development/SQLite-style runs skip localhost Redis for the process-level fallback. Production retains Redis fail-open/fail-closed behavior.

**Status:** Fixed.

## 5. Severity Summary

| Severity | Count |
|---|---:|
| Critical | 1 |
| High | 6 |
| Medium | 4 |
| Low | 0 |
| Informational | 0 |

Severity counts describe findings identified and prioritized during this pass.

## 6. Fixes Implemented

- Central active organization enforcement
- Owner-only owner-role assignment/removal
- JWT issuer/audience and WebSocket organization claims
- WebSocket tenant context
- Public suspended-organization rejection
- Rolling AI quota
- Session row locking
- Stronger password policy
- Reset-confirmation rate limiting
- Production docs/metrics restriction
- Security headers and tighter CORS
- Development Redis fallback
- Competition code length increased to 12 hex characters
- Source-name length limit

## 7. Tests Executed

```text
27 passed in 292.66s
```

The suite passed:

- Authentication, refresh, reset, and member RBAC
- Tenant isolation
- Suspended-organization mutation
- Owner-role escalation rejection
- AI tenant/RBAC/upload behavior
- Realtime ticket and replay behavior
- Competition lifecycle, snapshots, duplicate answers, and scoring

## 8. Remaining Risks

- The browser remains on localStorage token storage.
- RLS must be verified using a non-bypass PostgreSQL runtime role.
- Production Redis/PostgreSQL private-network and TLS settings require Render verification.
- Dependency npm/pip audit and Trivy scanning require CI tooling and network access.
- No malware scanner exists for uploaded documents.
- No penetration test or load test was performed.
- WebSocket connection/message limits and participant event privacy need deployment-specific tuning.
- Password reset delivery is not a functioning email workflow.
- Public competition codes and participant names remain intentionally identifiable through public flows.

## 9. Production Deployment Recommendations

1. Confirm HTTPS and private Redis/PostgreSQL networking in Render.
2. Run migrations before traffic and verify RLS policies after restore.
3. Configure a dedicated PostgreSQL role that cannot bypass RLS.
4. Add pip-audit, npm audit, Semgrep, Bandit, and Trivy to CI.
5. Smoke-test CSP and security headers from the deployed frontend origin.
6. Provision secure reset-token delivery.
7. Rotate all production credentials and remove development credentials.
8. Add malware scanning and persistent upload storage if source documents are sensitive.
9. Conduct an actual penetration test and load test before claiming production readiness.
10. Monitor auth failures, suspension changes, AI spend, authorization failures, and Redis outages.

## 10. Security Readiness Assessment

**Development/staging:** Security controls are materially hardened and automated regression coverage passes.

**Production launch:** Not yet fully production-certified. Critical launch gates remain Render runtime verification, RLS database-role verification, dependency scanning, CSP smoke testing, secret rotation, reset delivery, and a penetration test.
