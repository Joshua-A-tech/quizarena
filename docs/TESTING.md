# Testing

Run backend tests:
```bash
cd backend
.venv/bin/python -m pytest -q
```

Build frontend:
```bash
cd frontend
npm run build
```

## Included backend test suites
- `tests/test_health.py`: health endpoint
- `tests/test_scoring.py`: speed bonus bands, streak calculation, wrong-answer reset, and custom `scoring_config`
- `tests/test_hardening.py`: cross-tenant 403 isolation, participant auth 401, scoped competition creation
- `tests/test_auth_and_members.py`: refresh token rotation & reuse detection, logout revocation, password reset flow, member invite/RBAC/last-owner guard, participant token expiry, and 429 rate limiting
- `tests/test_lifecycle.py`: full platform approval -> competition creation/reordering -> session question snapshots -> participant registration/deduplication -> pause/resume -> answer submission -> `ScoreEvent` ledger -> results -> audit logs
- `tests/test_realtime_and_ws.py`: WS tickets (`participant`/`spectator`), broadcast on start, `since_seq` reconnect replay, unauthenticated `/question` rejection, deadline boundary 409, `auto_advance_due_sessions`, `/health/ready`, and `/metrics`
- `tests/test_ai_generation.py`: document extraction (`.txt`/`.md`/`.pdf`), provider JSON validation, mocked `gemini`/`openai_compatible`/`anthropic` HTTP adapters, end-to-end `mock` generation -> edit -> reject/restore -> approve -> question bank & competition attachment, RBAC, multi-tenant isolation, and rate limiting

## Recommended before 10,000-user production launch
- PostgreSQL integration suite verifying RLS policies with a non-`BYPASSRLS` role
- Multi-instance Redis pub/sub integration test
- k6 load tests at 100, 1,000, 5,000, 10,000, and 15,000 concurrent connections
