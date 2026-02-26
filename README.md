# OX Guard API

NestJS backend for async security vulnerability scanning via Trivy.

## Prerequisites

- Node.js 20+
- Docker (for PostgreSQL, Redis, and Trivy)
- Git

## Setup

```bash
# Start infrastructure
docker compose up -d db redis

# Install dependencies
npm install

# Configure environment
cp .env.example .env

# Start dev server (watch mode)
npm run start:dev
```

The API runs on `http://localhost:3000`.

## Architecture

```
ScanController (REST + GraphQL)
  -> ScanService (DB + queue)
    -> BullMQ queue
      -> ScanProcessor
        -> ScanEngineService (git clone + Trivy + stream-json)
```

Key design decisions:
- **Streaming JSON** — Trivy output (up to 500MB+) parsed via `stream-json` pipeline, peak memory ~500KB
- **BullMQ** — job persistence, concurrency control (1-4), stalled job detection, 10min lock duration
- **GraphQL** — lazy-loaded (`GRAPHQL_ENABLED=true`), Apollo Server conditionally `require()`'d to save ~15-25MB heap
- **256MB RAM constraint** — no `fs.readFile`/`JSON.parse` on scan output, only streaming

## API Endpoints

### REST

```bash
# Start a scan
curl -X POST http://localhost:3000/api/scan \
  -H "Content-Type: application/json" \
  -d '{"repositoryUrl":"https://github.com/Vladol/NodeGoat.git"}'

# Get scan by ID
curl http://localhost:3000/api/scan/<scanId>
```

### GraphQL (optional)

Set `GRAPHQL_ENABLED=true`, then use playground at `http://localhost:3000/graphql`.

### Health

- `GET /health/liveness`
- `GET /health/readiness`

## Environment Variables

See `.env.example` for all variables. Key ones:

| Variable | Default | Description |
|---|---|---|
| `DB_HOST` | localhost | PostgreSQL host |
| `REDIS_HOST` | localhost | Redis host |
| `SCAN_CONCURRENCY` | 1 | Parallel scans (max 4) |
| `GRAPHQL_ENABLED` | false | Enable Apollo GraphQL |
| `TRIVY_MODE` | docker | `docker` or `local` |

## Scripts

| Command | Description |
|---|---|
| `npm run start:dev` | Dev server with watch |
| `npm run build` | Production build |
| `npm run start:prod` | Start production |
| `npm test` | Unit tests |
| `npm run test:e2e` | E2E tests |
| `npm run test:cov` | Test coverage |
| `npm run lint` | ESLint with autofix |
| `npm run format` | Prettier |

## Testing

```bash
# All unit tests
npm test

# Single file
npx jest --testPathPattern=scan-engine

# E2E
npm run test:e2e

# Coverage
npm run test:cov
```

## OOM Self-Check

Verify the app stays within 256MB:

```bash
npm run build
node --max-old-space-size=150 dist/main.js
```
