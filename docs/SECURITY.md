# Security Notes

## Implemented
- Separate `admin`, `platform`, and `ws_ticket` JWT token types; `SECRET_KEY` and `BOOTSTRAP_ADMIN_PASSWORD` validated against insecure defaults in `production`.
- Password hashing with Argon2 through `pwdlib`.
- Refresh token rotation with reuse detection (revokes entire token family on reuse) and logout revocation.
- Password reset token issuance and confirmation (revokes active refresh tokens on reset).
- Participant tokens are stored as SHA-256 hashes and checked against `PARTICIPANT_TOKEN_EXPIRE_HOURS`.
- Short-lived signed WebSocket tickets (`POST /sessions/{id}/ws-ticket`) scoped by session and role (`participant`, `host`, `spectator`).
- Membership and RBAC checks (`owner`, `admin`, `editor`, `viewer`) on organization routes, plus last-owner protection.
- Composite tenant-aware foreign keys and PostgreSQL RLS policies (`0002_hardening_and_features`, `0003_ai_question_generation`) with transaction-local `app.current_organization_id`.
- Question API responses omit correctness flags (`is_correct`).
- AI upload and prompt-injection guards: extension/MIME/signature/size validation for `.pdf`/`.txt`/`.md`, strict JSON schema validation of AI outputs, untrusted `<source_content>` isolation, per-org concurrent job limit, and `editor`/`admin`/`owner` RBAC on generation and draft review actions.
- Sliding-window rate limiting (Redis-backed with in-memory fallback) on login, refresh, registration, password reset, answer submission, AI generation, and WS ticket issuance.
- Audit logging for organization onboarding, platform approvals/suspensions, membership changes, competition mutations, and session lifecycle actions.

## Required before public production
- Terminate TLS at a reverse proxy/load balancer and configure strict production `FRONTEND_URL` CORS origins.
- Use a dedicated non-`BYPASSRLS` PostgreSQL role for the application runtime.
- Wire an email provider for password reset token delivery (non-production returns the reset token in the API response for testing).
- Move participant/admin auth tokens from `localStorage` to `HttpOnly`, `Secure`, `SameSite` cookies with CSRF protection if required by your threat model.
- Conduct dependency vulnerability scanning, penetration testing, and load testing.
