# Dependency and Supply-Chain Audit

## Scope

Backend Python dependencies, frontend npm dependencies, container base images, and repository secret/configuration exposure.

## Backend

`backend/requirements.txt` uses bounded lower/upper ranges:

- FastAPI `>=0.115,<1`
- SQLAlchemy `>=2.0,<3`
- Alembic `>=1.14,<2`
- Psycopg `>=3.2,<4`
- PyJWT `>=2.10,<3`
- pwdlib/Argon2 `>=0.2,<1`
- Redis `>=5,<7`
- pypdf `>=5.0,<6`

This limits accidental major upgrades but does not pin resolved versions for supply-chain reproducibility. The initial audit could not execute `pip-audit` because it was not installed. It should be run in an isolated environment or CI.

## Frontend

`frontend/package.json` uses semver ranges and `@vitejs/plugin-react: "latest"`. npm lockfile dependencies require npm audit. The initial audit could not execute npm audit because Node/npm was unavailable in the audit environment.

The Vite plugin should be pinned to an exact compatible version rather than `latest`.

## Containers

- Backend: `python:3.12-slim`
- Frontend: `node:22-alpine`
- PostgreSQL: `postgres:17`
- Redis: `redis:7-alpine`

Base images should be pinned to immutable digests or a reviewed patch tag and scanned in CI with Trivy. The frontend container runs Vite development server; for production Render uses static build artifacts, but container deployments may expose the dev server and source.

## Secret Exposure

No live provider key was found in repository text or backend/frontend source. Example files contain placeholders only. The test suite contains a literal test password, which is not a production secret.

Production Gemini credentials are supplied through Render environment settings and backend configuration. `.env` should remain ignored and never committed.

## Recommended Commands

```powershell
python -m pip install pip-audit bandit semgrep
python -m pip_audit -r backend/requirements.txt
python -m bandit -r backend/app -ll
npm --prefix frontend audit --omit=dev
npx --prefix frontend vite build
trivy fs --severity HIGH,CRITICAL .
```

## Status

Dependency scanning is a required CI gate but was not completed in the audit shell due to missing npm and pip-audit executables. No CVE result should be inferred from the absence of tooling.
