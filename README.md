# AI Voice Platform MVP

Node.js + TypeScript backend for a technical assessment. Accepts simulated inbound call webhooks, validates payloads, persists call records with idempotency, generates mock summaries, and sends mock SMS notifications via an async queue (AWS SQS or in-process fallback).

## Prerequisites

- Node.js 20+
- Docker (PostgreSQL)
- npm

## Setup

```bash
cp .env.example .env
docker compose up -d postgres
npm install
npx prisma migrate dev
npm run dev
```

When using real SQS, run the worker in a second terminal:

```bash
npm run worker
```

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `NOTIFICATION_TO_NUMBER` | Yes | SMS recipient for call summaries |
| `PORT` | No | HTTP port (default `3000`) |
| `TWILIO_MOCK` | No | `true` = mock SMS (default in `.env.example`) |
| `SKIP_TWILIO_SIGNATURE` | No | `true` = skip signature check (dev only) |
| `TWILIO_AUTH_TOKEN` | For prod webhooks | Twilio auth token |
| `WEBHOOK_BASE_URL` | For signatures | Public base URL for validation |
| `AWS_SQS_QUEUE_URL` | No | SQS URL; omit for in-process queue |

See `.env.example` for the full list.

## API usage

**Inbound webhook**

```bash
curl -X POST http://localhost:3000/webhooks/inbound-call \
  -H "Content-Type: application/json" \
  -d '{
    "eventId": "evt_01HZYXK9Q2W3E4R5T6Y7U8V9W",
    "callSid": "CAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "from": "+15551234567",
    "to": "+15559876543",
    "direction": "inbound",
    "status": "completed",
    "durationSeconds": 42,
    "startedAt": "2026-05-27T10:00:00.000Z",
    "endedAt": "2026-05-27T10:00:42.000Z",
    "transcript": "Customer asked about billing."
  }'
```

**Retrieve calls**

```bash
curl "http://localhost:3000/calls?limit=20"
curl "http://localhost:3000/calls/<uuid>"
curl http://localhost:3000/health/ready
```

OpenAPI: `docs/openapi.yaml`, or `GET /docs` when the server is running.

## Tests

```bash
docker compose up -d postgres-test
npm test
```

Tests use `postgresql://voice:voice@localhost:5433/voice_platform_test` by default (`tests/setup.ts`). Override with `TEST_DATABASE_URL` or `DATABASE_URL` if needed.

## Architecture and scaling

Scaling notes for ~100x call volume: [docs/SCALING.md](docs/SCALING.md).

**Idempotency:** `Idempotency-Key` header or body `eventId`; unique DB constraint; duplicates return `200` without re-enqueueing SMS or regenerating summaries.

**SMS:** After persist, jobs go to SQS (or in-memory queue locally); `TWILIO_MOCK=true` logs a fake send.

## Project structure

```
src/           routes, services, middleware, workers
tests/         Vitest + Supertest
prisma/        schema and migrations
docs/          SCALING.md, openapi.yaml
```

## Estimated time spent

~3 hours

# Scaling to 100x Call Volume

How the MVP architecture evolves when inbound webhook volume grows roughly 100x.

## Webhook tier

API instances remain **stateless** behind an Application Load Balancer (ALB). Each instance validates signatures, enforces idempotency, persists minimal call metadata, and returns quickly. Auto Scaling groups (ECS/Fargate or EKS) scale on CPU, request rate, and p95 latency. Health checks use `/health` (liveness) and `/health/ready` (DB connectivity).

## Idempotency at scale

The database **unique constraint on `eventId`** remains the source of truth. Under concurrent duplicate deliveries, one insert wins and others hit `P2002` and fetch the existing row—no duplicate SMS or summary work. At very high replay rates, add a **Redis cache** (`SETNX eventId → callRecordId`, short TTL) in front of Postgres to absorb hot duplicate keys before they hit the DB.

## Async decoupling (critical at 100x)

Webhooks must **ack fast** (<200ms). Heavy work—AI summarization, enrichment, SMS—belongs **after** the HTTP response. **Amazon SQS** (or Kinesis for ordered streams) decouples ingestion from notification workers. The webhook writes the row, enqueues `{ callRecordId, to, body }`, and returns `201`. Workers scale independently with bounded concurrency. This pattern prevents Twilio/provider timeouts and avoids tying HTTP thread pool size to SMS latency.

## Database

Use **RDS PostgreSQL** with read replicas for `GET /calls` list/detail. **PgBouncer** or **RDS Proxy** pools connections across many API/worker tasks. Indexes on `eventId` (unique), `callSid`, and `createdAt` support idempotency and pagination. Archive cold records to S3/Glacier or partition by month when the table exceeds tens of millions of rows.

## Twilio rate limits

Workers should use **limited concurrency** (e.g. 10–50 parallel sends per account), exponential backoff on 429/5xx, and a **dead-letter queue (DLQ)** for poison messages. Retry policies live in SQS redrive policies. Monitor error rates and queue age.

## Observability

Emit **CloudWatch** metrics: webhook rate, 4xx/5xx, idempotent replay count, SQS depth, SMS success/failure, DB latency. **Structured JSON logs** (pino) with `requestId`, `eventId`, `callSid`. Add **OpenTelemetry** or X-Ray for distributed traces across API → SQS → worker → Twilio.

## Multi-region / HA

**MVP:** single region, multi-AZ RDS and ECS. **Later:** active-passive or active-active in a second region with global accelerator or Route 53 failover; replicate SQS cross-region or use regional queues with idempotent consumers; accept eventual consistency for read APIs or route reads to primary. Twilio webhooks target one primary region unless you implement geo-routing and shared idempotency (DynamoDB global tables or centralized event store).

## Deployment sketch

- **API:** ECS Fargate service + ALB + secrets from AWS Secrets Manager
- **Worker:** separate ECS service polling SQS
- **Alternative:** API Gateway + Lambda for webhooks (with provisioned concurrency), SQS-triggered Lambda for SMS

The MVP's SQS + worker split is intentional: it is the smallest change that survives 100x without redesigning the webhook path.