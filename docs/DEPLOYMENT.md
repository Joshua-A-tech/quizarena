# Deployment

## Development
Copy `.env.example` to `.env`, set PostgreSQL password and a random SECRET_KEY, then:
```bash
docker compose up --build
docker compose exec backend python -m app.scripts.bootstrap_admin
```

## Production requirements
- Managed PostgreSQL with backups and point-in-time recovery
- Redis with suitable persistence/availability configuration
- TLS termination and secure headers
- Separate secrets management
- Non-root containers and restricted network access
- Multiple API instances behind a load balancer
- Shared WebSocket fan-out and distributed event processing
- Worker process for outbox and scheduled competition events
- Metrics, logs, traces and alerting
- Automated migrations with controlled deployment
- Load and security testing

Do not treat the development Compose configuration as a production deployment.
