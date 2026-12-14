# Deployment

## Local development

Copy `.env.example` to `.env`, set local database credentials, then:

```bash
docker compose up --build
docker compose exec backend python -m app.scripts.bootstrap_admin
```

## Render free trial with Neon

For the manual free-tier setup, create a Neon Postgres project and copy its
pooled connection string from **Connect**. Use the pooled host (with
`-pooler`), and keep Neon's `sslmode=require` and `channel_binding=require`
parameters. The application normalizes the URL for psycopg 3 and requires TLS
in production. Create a Render Key Value in the same region as the API and use
its internal connection string.

Copy `deployment.env.example` to `deployment.env`, fill in the values locally,
then import it in the Render API service under **Environment → Add variable →
Import from .env**. The local `deployment.env` is gitignored. Set
`GEMINI_API_KEY` only in this private file/Render environment, never in the
frontend. Set a unique `SECRET_KEY`, a non-default admin email, and a unique
admin password of at least 16 characters. The API refuses production startup
if PostgreSQL, Redis, Gemini, secure secrets, or the required no-mock settings
are missing.

Create the API as a Web Service from the GitHub repository (`main` branch),
with root directory `backend` and build command `pip install -r
requirements.txt`. For a free instance, use this start command because free
services don't support a pre-deploy command or Shell:

```sh
alembic upgrade head && python -m app.scripts.bootstrap_admin && uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips='*'
```

The migration command runs at each startup, and the admin bootstrap is
idempotent. Keep one API instance. For a paid Blueprint deployment,
`render.yaml` instead runs migrations in `preDeployCommand`.

For the Vercel frontend, set `VITE_API_BASE_URL` from `vercel.env.example` to
the API HTTPS origin. It is a public build-time URL, not a secret. Set
`FRONTEND_URL` and `CORS_ORIGINS` in Render to the exact Vercel origin. The
frontend appends `/api/v1` and derives secure `wss:` WebSocket URLs.

## Limits and verification

Render's free API sleeps after inactivity and can take about a minute to wake;
WebSocket sessions can disconnect. Free Render Postgres is limited to 1 GB,
has no backups, and expires after 30 days. Free Key Value data is not persisted
across restarts. Treat this as a demo only and export the Neon database before
changing hosts. Keep `SECRET_KEY` unchanged when migrating if existing JWTs
should remain valid.

Uploaded documents are extracted synchronously and aren't retained as files;
the extracted preview and document metadata are stored with generation jobs.
AI generation also runs inside the API request rather than a durable worker.
Don't rely on in-progress generation surviving an API restart. The
auto-advance scheduler runs inside the API process, so don't scale above one
API instance while it is enabled. Redis pub/sub fans out WebSocket events but
doesn't coordinate that scheduler.

Verify `/health`, `/health/ready`, frontend route refresh, organization
registration and approval, tenant-scoped operations, and a small Gemini
generation request with a non-sensitive text fixture. Confirm the job reports
Gemini, then approve a draft and check the organization's question bank. Never
include API keys in logs or test output.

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
