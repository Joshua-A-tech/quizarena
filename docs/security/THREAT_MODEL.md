
# QuizArena Threat Model

## Scope

This threat model covers the FastAPI backend, React/Vite frontend, PostgreSQL, Redis, WebSocket session service, AI providers, uploaded source documents, and Render deployment.

## Critical Assets

- User and platform-administrator credentials
- JWT and refresh tokens
- Organization membership and role assignments
- Tenant question banks and competition configuration
- AI provid
er API credentials
- Uploaded documents and extracted source text
- Live competition sessions and answer/score data
- WebSocket event streams and participant identity
- PostgreSQL, Redis, migration state, audit logs, and backups

## Trust Boundaries

1. Browser and public participant client to API/WebSocket
2. API to PostgreSQL
3. API to Redis
4. API to external AI providers
5. Upload request to document parser and AI service
6. Platform administrator context to organization data
7. Organization identity supplied by route/header/body to server-side membership
8. Render proxy/load balancer to application process

## Roles and Actors

| Actor | Capabilities |
|---|---|
| Anonymous visitor | Public competition lookup/register; public session read paths |
| Registered participant | Join/register and submit answers with opaque participant token |
| Organization viewer | Read organization resources |
| Organization editor | Create/edit questions, competitions, AI drafts |
| Organization administrator | Administrative membership actions and tenant resources |
| Organization owner | Highest organization role; can manage members |
| Platform administrator | Approve/suspend organizations and view platform audit logs |
| Malicious organization administrator | Attempts to alter role assignments or access another tenant |
| Malicious participant | Attempts answer/timing/identity manipulation |
| Compromised API credential holder | Attempts provider abuse, tenant access, or secret reuse |
| External attacker | Attempts auth abuse, injection, BOLA, token theft, DoS |
| Malicious/compromised AI response | Attempts prompt/output abuse |

## Data Flows

- Login/register/password-reset requests reach PostgreSQL; credentials are Argon2-hashed and refresh-token hashes are stored.
- Organization routes resolve membership server-side and set PostgreSQL tenant context.
- Competition and session operations read/write tenant-owned rows and publish events through Redis.
- Participant registration issues an opaque token; answer submission is validated against server session state and server time.
- AI generation sends extracted document text to an external provider and stores validated drafts for human approval.
- Static frontend requests API over HTTPS in production and stores application tokens in localStorage.

## Attack Surfaces

- `/api/v1/auth/*`
- Organization/member management routes
- Competition/question/session routes
- Public participant registration and answer endpoints
- WebSocket ticket issuance and session socket
- AI generation/upload endpoints
- FastAPI docs, metrics, health endpoints
- Frontend localStorage and browser-delivered JavaScript
- PostgreSQL/Redis credentials and Render environment variables
- Dependencies and container base images

## STRIDE Summary

- **Spoofing:** User/participant identity must remain tied to tokens and membership; access and WebSocket token types are separated.
- **Tampering:** Request bodies and client timing cannot determine correctness or score. PostgreSQL constraints and tenant scoping are required.
- **Repudiation:** Audit records cover key organization, competition, member, session, and AI operations.
- **Information disclosure:** Tenant boundaries, response filtering, and public endpoints require explicit policy. JWTs and provider credentials must remain off the browser.
- **Denial of service:** Auth, AI, answer, upload, payload-size, and WebSocket limits are required.
- **Elevation of privilege:** Role assignment and suspended-organization checks must reject unauthorized promotions and privileged operations.

## Security Controls Observed

- Argon2 password hashing
- Separate JWT subject types and short-lived WebSocket tickets
- Refresh-token rotation, reuse detection, and password-reset revocation
- Organization membership checks and role restrictions
- PostgreSQL composite foreign keys and tenant RLS policies
- AI JSON validation and human draft approval
- Redis-backed rate limiting with production fail-closed behavior
- Participant token hashes and SHA-256 storage
- Server-side deadline and scoring enforcement
- Audit event records

## Residual Risks

- Browser tokens in localStorage remain vulnerable to token theft through script injection.
- External provider availability, model behavior, and cost are operational dependencies.
- RLS effectiveness depends on application tenant context and a non-bypass database role.
- Redis availability can affect rate limiting and realtime fan-out.
- Public session/leaderboard data may disclose participant names or activity.
- Static deployment headers and CSP require explicit infrastructure configuration.
- Automated controls do not replace penetration testing or production incident monitoring.
