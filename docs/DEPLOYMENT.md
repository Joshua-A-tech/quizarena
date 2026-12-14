# Deployment

## Local development

Copy `.env.example` to `.env`, set local database credentials, then:

```bash
docker compose up --build
docker compose exec backend python -m app.scripts.bootstrap_admin
```

## Render Blueprint

`render.yaml` defines a static frontend, FastAPI web service, managed PostgreSQL
database, and private Key Value instance. The backend, database, and Key Value
are placed in Oregon; Render serves the static frontend through its global CDN.
Connect this repository to Render and create a Blueprint from `render.yaml`.
The API uses the database's internal connection string, and the API and Key
Value service communicate over Render's private network. The frontend is
served over HTTPS and rewrites client-side routes to `index.html`.

The Blueprint generates `SECRET_KEY` in Render and deliberately requests the
remaining secret values during setup; enter them in Render's Environment
settings and never in Git:

- `GEMINI_API_KEY`: a valid Google Gemini API key.
- `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`: credentials for the
  initial platform administrator; use a non-default email and a unique
  password of at least 16 characters.

The API refuses production startup if the database is SQLite, Redis is not
configured, the JWT secret or bootstrap password is insecure, Gemini is not
configured as the default provider, or mock fallback/provider overrides are
enabled. Do not configure any API secrets on the static site. The supported
production model is `gemini-2.5-flash`; adjust `GEMINI_MODEL` in the API
environment only to a model available to the Google project.

Render runs `alembic upgrade head` once as the pre-deploy command, rather than
at each API process startup. Check the deployment log for the migration result.
After the API is healthy, use Render's private Shell on the API service to
bootstrap the first administrator:

```bash
python -m app.scripts.bootstrap_admin
```

This is an operator-only command; there is no public bootstrap endpoint. Store
the admin credentials in an approved password manager and rotate them after
initial login.

The frontend reads `VITE_API_BASE_URL` at build time as the API origin, and
appends `/api/v1`. It rejects non-HTTPS API URLs in production. Set both
`FRONTEND_URL` and `CORS_ORIGINS` on the API to the exact deployed frontend
origin when using a custom domain.

## Operational limits and verification

The database stores application records persistently. Uploaded documents are
extracted synchronously and are not retained as files; the extracted preview
and document metadata are stored with generation-job records. No persistent
file/object storage integration currently exists.

AI generation currently runs inside the API request and is not a durable
background queue. Do not treat this configuration as ready for high-volume
generation or rely on it for work that must survive an API restart. A durable
worker/queue should be implemented before enabling that workload. The
competition auto-advance scheduler also runs inside the API process, so keep
the API at one instance while auto-advance is enabled. Redis pub/sub fans
WebSocket events across API instances, but it does not coordinate that
scheduler.

`/health/ready` checks PostgreSQL and Redis and returns HTTP 503 if either is
unavailable in production. After deployment, verify `/health`, `/health/ready`,
the frontend route refresh, organization registration/approval, tenant-scoped
operations, and a small Gemini generation request with a non-sensitive text
fixture. Check the generation job's provider/model and usage metadata, approve
a draft, and confirm it appears in the organization question bank. Do not
include API keys in logs, screenshots, or test output.
