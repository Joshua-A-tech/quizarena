# Security Remediation Plan

## Priority 1 - Critical/High

| ID | Remediation | Target |
|---|---|---|
| SEC-001 | Restrict organization owner-role assignment to active owners; prevent admins from promoting themselves or others to owner | Organization membership APIs |
| SEC-002 | Add central suspended-organization enforcement to every privileged organization operation | Membership dependency and session/competition routes |
| SEC-003 | Set tenant context for all PostgreSQL tenant operations, including participant and WebSocket flows | Database dependency and realtime handler |
| SEC-004 | Move access/refresh tokens out of localStorage or add a CSP-compatible XSS/CSRF mitigation | Frontend and auth architecture |
| SEC-005 | Add deployment security headers and CSP | Render static service/backend middleware |
| SEC-006 | Add organization-level AI quotas and webhook-independent daily usage limits | AI service and usage model |
| SEC-007 | Bound concurrent answer/advance operations against database transactions | Session/scoring services |

## Priority 2 - Medium

| ID | Remediation | Target |
|---|---|---|
| SEC-008 | Improve password policy and add reset-confirmation rate limiting | Auth schemas/routes |
| SEC-009 | Add issuer/audience/required claims to JWTs | JWT security module |
| SEC-010 | Add public-session and public-answer privacy policy enforcement | Session read APIs |
| SEC-011 | Add explicit JSON payload and source-name limits | FastAPI/API schemas |
| SEC-012 | Expose FastAPI docs/metrics only outside production or authenticate metrics | Main app |
| SEC-013 | Add WebSocket connection/message/frame and replay limits | Realtime manager/socket |
| SEC-014 | Increase competition code entropy or add collision-safe retry | Participant registration |
| SEC-015 | Add file malware scanning and persistent document retention policy | AI upload pipeline |

## Priority 3 - Low/Operational

| ID | Remediation | Target |
|---|---|---|
| SEC-016 | Pin dependencies and base-image digests; enable CI scans | Dependencies/containers |
| SEC-017 | Add request correlation and security event logging | Observability |
| SEC-018 | Use dedicated non-bypass PostgreSQL role | Render/database |
| SEC-019 | Document backups, restore drills, key rotation, and repository access controls | Operations |
| SEC-020 | Reject unexpected Pydantic fields and response model sensitive-field review | Schemas/routes |

## Verification Strategy

Every fix requires a focused regression test:

- Admin owner-promotion rejection
- Suspended organization mutation rejection
- Cross-tenant competition, question, session, AI, draft, and document access rejection
- Expired/invalid/wrong-type JWT rejection
- AI mock/provider and payload limits
- WebSocket unauthenticated/cross-tenant rejection
- Duplicate/deadline/concurrent answer enforcement
- Security headers and CSP smoke test

The existing suite must remain enabled. No test may be removed or weakened to achieve a passing result.
