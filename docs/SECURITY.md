# Security Notes

## Implemented
- Separate platform and organization authentication token types.
- Password hashing with Argon2 through pwdlib.
- Participant tokens are stored as SHA-256 hashes.
- Membership checks are applied to organization routes.
- Question API responses omit correctness flags.
- Answer endpoint checks participant/competition/session association.
- CORS is configured for the local frontend.

## Required before public production
- Replace development secrets and enforce strong secret validation.
- Use secure, HttpOnly, SameSite cookies or carefully managed short-lived tokens.
- Implement refresh-token rotation and revocation.
- Rate-limit login, registration, answer and WebSocket operations.
- Add tenant-aware composite constraints and PostgreSQL RLS on every tenant table.
- Use short-lived WebSocket tickets and authorize each subscription.
- Add CSRF protections if cookie authentication is used.
- Add platform/tenant audit logs and support-access auditing.
- Add immutable question snapshots and robust deadline/answer transaction locking.
- Review dependency vulnerabilities and conduct penetration testing.
- Avoid exposing participant tokens in URLs; the MVP query parameter is for development convenience and must be replaced before production.
