# Testing

Run backend tests:
```bash
cd backend
pytest -q
```

Included tests:
- Health endpoint
- Speed bonus boundaries
- Streak bonus calculation
- Wrong-answer streak reset

Add before production:
- Tenant A cannot access tenant B resources
- Platform role and organization role separation
- Registration duplicate race tests
- Answer deadline boundary and concurrent duplicate submission tests
- Competition lifecycle tests
- WebSocket authorization and reconnect tests
- PostgreSQL integration tests (SQLite is used by the starter test fixture)
- Redis event fan-out tests
- k6 load tests at 100, 1,000, 5,000, 10,000 and 15,000 connections

The current test suite is a starter suite, not a production acceptance suite.
