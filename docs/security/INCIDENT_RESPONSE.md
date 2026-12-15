# Incident Response and Recovery

## Severity and Activation

- **Critical:** confirmed cross-tenant access, account takeover, provider-key compromise, arbitrary code execution, or active data corruption.
- **High:** unauthorized privilege change, prolonged auth bypass, Redis/PostgreSQL compromise, or sensitive data exposure.
- **Medium:** limited abuse, rate-limit bypass, or localized integrity issue.
- **Low:** informational logging or configuration weakness with no confirmed exposure.

Activate the platform administrator and hosting-owner contacts for Critical/High incidents.

## Containment

1. Suspend affected organization(s) through the platform API.
2. Disable the affected API account or platform account.
3. Rotate JWT signing keys and revoke refresh-token families.
4. Revoke and rotate compromised Gemini/OpenAI/Anthropic keys.
5. Rotate PostgreSQL and Redis credentials where applicable.
6. Preserve audit logs and application logs.
7. Restrict CORS and temporarily disable AI generation if it is the abuse vector.
8. Disable affected deployment or route if a complete fix is not immediately available.

## Account Compromise

- Suspend or deactivate the account.
- Revoke active refresh tokens and rotate access signing secrets if necessary.
- Review membership changes and organization actions for the affected account.
- Force password reset and verify the new password has not been reused.
- Review login/rate-limit telemetry and source IPs.

## Provider or Secret Compromise

- Remove compromised credentials from Render.
- Revoke keys at the provider.
- Generate least-scoped replacement credentials.
- Review provider usage/billing records for unauthorized spend.
- Verify production mock fallback remains disabled.

## Database Recovery

- Stop writes before destructive recovery.
- Restore only to a new database or isolated staging environment.
- Run Alembic migration checks before reconnecting application traffic.
- Verify tenant RLS policies and composite constraints after restoration.
- Rotate database credentials after an exposed credential event.
- Validate representative tenant isolation and answer/score integrity before return to service.

## Redis Recovery

- Restore data only if required; session/leaderboard state can be rebuilt from PostgreSQL where supported.
- Do not expose Redis publicly.
- Reconnect application with TLS and private credentials.
- Review Redis event channels for cross-tenant leakage.

## Security Event Investigation

Record:

- Request ID and timestamp
- Actor and organization identifiers
- Resource and route
- Token subject type and account status
- Source IP and proxy information
- Authorization result
- Provider/job identifiers for AI failures
- Database and Redis error state

Do not record passwords, raw JWTs, refresh tokens, reset tokens, provider keys, or extracted document content.

## Post-Incident

- Produce a timeline and impact assessment.
- Preserve evidence.
- Rotate any credentials touched by the incident.
- Patch and add a regression test.
- Reassess related trust boundaries.
- Notify affected users/organizations where required.
