# System Architecture

## Decision

ProcureFlow uses a **modular monolith** architecture (`apps/api` NestJS 11 + `apps/web` Next.js 16 App Router). Backend domains live as explicit NestJS modules inside a single deployable API service so Source-to-Pay state transitions share ACID PostgreSQL transactions.

## Backend Modules (`apps/api`)

- **Auth, Setup & Users** — JWT access tokens (`15m`), atomic rotating `HttpOnly` refresh cookies with family reuse detection, self-service workspace bootstrapping, and user provisioning.
- **Organizations & Demo Sandbox** — Multi-tenant workspace isolation, one-click demo seeding (`PT Surya Karya Manufaktur (Demo)`), live RBAC role switching, and row-locked demo resets (`isDemo = true`).
- **Vendors & Budgets** — Supplier master compliance (Tax ID, bank account verification) and row-locked budget allocation, commitment, and verified spend tracking (`BIGINT` integer cents).
- **Purchase Requests & Approvals** — Department-scoped demand creation, manager approval routing, and segregation of duties (SoD).
- **RFQs & Quotes** — Competitive supplier invitations, itemized quote comparison, and atomic award selection.
- **Purchase Orders & Goods Receipts** — PO approval/issuance with budget commitment locks, and partial/full warehouse GRN verification with PO row locks.
- **Invoices & AI 3-Way Match Audit** — Deterministic 7-category 3-way match engine (`match-engine.ts` + `match-engine.rules.ts`), Gemini 4 fallback chain (`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine`), multimodal PDF/image invoice OCR (`invoice-ocr.service.ts` + `invoice-ocr.parser.ts`), grounded Audit Copilot (`audit-copilot.service.ts` + `audit-copilot.helper.ts`), and async batch audit queue (`batch-audit-queue.service.ts`).
- **Attachments, Notifications & Audit Trail** — Local/S3 object storage with magic-byte validation, workflow notifications, and append-only `AuditLog` entries.
- **Health & Observability** — `/health` liveness, `/health/ready` dependency readiness (PostgreSQL reconnect-resilient probe, Redis, queue mode, AI engine), Admin `/api/audit/system-health`, CRLF-sanitized `x-request-id` correlation headers, structured JSON request logs, and optional Sentry envelope reporting.

## Request Path

```text
Browser
  -> Next.js 16 App Router UI (apps/web)
  -> REST API + x-request-id + HttpOnly Refresh Cookie
  -> Helmet / CORS / RequestIdMiddleware / ValidationPipe
  -> JwtGuard -> RolesGuard -> RateLimitGuard
  -> NestJS Module Controller & Domain Service
  -> Prisma ORM / PostgreSQL 16 (Row-Locked Transactions)
```

## Architecture Decisions & Trade-offs

| Decision | Rationale | Trade-off |
| --- | --- | --- |
| **NestJS modular monolith over microservices** | Procurement transitions (PO issuance + budget lock, GRN updates, invoice approval + commitment release) require single-DB ACID transactions. | Modules share one runtime process; horizontal scaling scales the entire API unit. |
| **Shared PostgreSQL schema with `organizationId` scoping** | Simplifies migrations, connection pooling, and cross-module Prisma queries. | Tenant isolation relies on disciplined service-layer `organizationId` predicates and automated tests rather than separate DBs or PostgreSQL RLS. |
| **Deterministic rules engine first, LLM second** | Variance scores, prevented-overbilling totals, and SoD flags must be reproducible without external AI availability. | Deterministic templates produce less varied prose than live LLM summaries when `GEMINI_API_KEY` is unset. |
| **In-process fallback when Redis is unavailable** | Keeps local development, CI, and single-instance deployments functional without requiring Redis as a hard boot dependency. | In-process batch jobs are ephemeral to one Node.js process; multi-replica production deployments should configure `REDIS_URL`. |
| **Bounded list queries (`take: 100–150`)** | Prevents unbounded table scans and keeps dashboard/audit overview latency predictable. | High-volume tenants would eventually need cursor-based pagination across list endpoints. |

## Environment Variables

All keys match [`.env.example`](../.env.example):

| Variable | Scope | Default / Example | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | API / Web | `development` | Runtime mode (`development`, `test`, `production`) |
| `API_PORT` / `PORT` | API | `4000` | HTTP port (`PORT` takes precedence on PaaS hosts) |
| `WEB_PORT` | Web | `3000` | Next.js server port |
| `DATABASE_URL` | API | `postgresql://procureflow:...@localhost:5432/procureflow?schema=public` | PostgreSQL connection string |
| `REDIS_URL` | API | `redis://localhost:6379` | Optional; omit to use the in-process async batch queue fallback |
| `JWT_SECRET` | API | — | Signing secret for JWT access tokens |
| `JWT_REFRESH_SECRET` | API | — | HMAC secret for hashed refresh tokens |
| `ACCESS_TOKEN_TTL` | API | `15m` | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | API | `14` | Refresh token cookie and DB validity window |
| `FRONTEND_ORIGIN` | API | `http://localhost:3000` | Comma-separated CORS origins (`FRONTEND_URL` also merged if set) |
| `COOKIE_SECURE` | API | `false` | Set `true` over HTTPS |
| `COOKIE_SAME_SITE` | API | `lax` | Set `none` for cross-origin HTTPS frontend/API deployments |
| `COOKIE_DOMAIN` | API | *(empty)* | Optional cookie domain override |
| `ALLOW_PUBLIC_REGISTRATION` | API | `true` | Toggle self-service `/register` workspace creation |
| `OPENAPI_ENABLED` | API | `false` | Swagger `/docs` toggle (auto-enabled in dev unless `false`; off in prod unless `true`) |
| `STORAGE_DRIVER` | API | `local` | Attachment driver (`local` or `s3`) |
| `STORAGE_LOCAL_DIR` | API | `./tmp/uploads` | Local disk root when `STORAGE_DRIVER=local` |
| `S3_REGION` / `S3_BUCKET` / `S3_ENDPOINT` | API | `ap-southeast-1` / `procureflow` | S3-compatible bucket config when `STORAGE_DRIVER=s3` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | API | *(empty)* | S3 credentials when `STORAGE_DRIVER=s3` |
| `GEMINI_API_KEY` | API | *(empty)* | Optional Gemini API key (falls back deterministically when omitted) |
| `GEMINI_MODEL` | API | `gemini-4-hydrogen` | Primary Gemini model in the fallback chain |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | API / Web | *(empty)* | Optional Sentry error telemetry |
| `NEXT_PUBLIC_API_URL` | Web | `http://localhost:4000` | Public API base URL for Next.js client requests |
| `NEXT_PUBLIC_CURRENCY` | Web | `IDR` | Display currency code |
| `LOG_LEVEL` | API | `info` | Runtime log verbosity |
