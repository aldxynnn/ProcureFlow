<div align="left">
  <img src="apps/web/public/procureflow-wordmark.svg" alt="ProcureFlow" height="44" />
  <p><strong>Multi-tenant procurement workflow, spend control, and 3-way invoice matching platform built with Next.js, NestJS, PostgreSQL, and Redis.</strong></p>
</div>

[![Live Demo](https://img.shields.io/badge/Live%20Demo-procureflow--hq.vercel.app-0F172A?style=flat-square&logo=vercel&logoColor=white)](https://procureflow-hq.vercel.app)
[![ProcureFlow CI](https://img.shields.io/github/actions/workflow/status/aldxynnn/ProcureFlow/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/Release-v2.1.0-0F172A?style=flat-square)](https://github.com/aldxynnn/ProcureFlow/releases/tag/v2.1.0)
[![Tests](https://img.shields.io/badge/Tests-54%20CI%20%2851%20Unit%20%2B%203%20API%20E2E%29-16A34A?style=flat-square)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-0F172A?style=flat-square&logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-11.2-0F172A?style=flat-square&logo=nestjs)](https://nestjs.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20Prisma-0F172A?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat-square)](LICENSE)

ProcureFlow models an end-to-end Source-to-Pay workflow — Purchase Requests, Manager Approvals, RFQs and Vendor Quotes, Purchase Orders, Goods Receipts, Budget Commitments, and 3-Way Invoice Verification — inside a multi-tenant modular monolith.

A live sandbox is available at **[procureflow-hq.vercel.app](https://procureflow-hq.vercel.app)** using the **Try Live Demo (One-Click)** button on the sign-in page. It opens an isolated demo tenant with live role switching (`ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, `EMPLOYEE`), pre-seeded match anomalies, sample PDF OCR extraction, and a transactional data reset.

---

## Interface Overview

| Spend Overview & Action Queue | 3-Way Match & Anomaly Audit |
| --- | --- |
| ![Spend Overview Dashboard](docs/screenshots/dashboard.png)<br />*Role-scoped overview with open approvals, vendor spend share, department budget utilization, and invoice audit distribution.* | ![3-Way Match Audit Workspace](docs/screenshots/ai-three-way-match.png)<br />*Line-level PO ↔ GRN ↔ Invoice comparison table, risk score (`0–100`), anomaly flags, and finance approve/hold/dispute controls.* |

| Invoice OCR Upload & Audit Copilot | Purchase Orders & Goods Receipts |
| --- | --- |
| ![Invoice OCR Upload and Copilot](docs/screenshots/ai-ocr-copilot.png)<br />*PDF/image invoice extraction with field confidence, variance preview against PO/GRN lines, and grounded Q&A drawer.* | ![Purchase Order Workbench](docs/screenshots/procurement-workflow.png)<br />*PO approval, segregation-of-duties enforcement, and partial/full goods receipt capture.* |

| Sign-In & Role Scope Preview | Multi-Tenant Workspace Registration |
| --- | --- |
| ![Sign-In View](docs/screenshots/demo-login.png)<br />*Email/password sign-in, optional workspace slug, role permission preview, and one-click demo launcher (`/login` redirects to `/`).* | ![Workspace Registration](docs/screenshots/workspace-register.png)<br />*Self-service tenant creation (`Organization`, `Administrator`, `Initial department`) with optional sample data seeding.* |

---

## Core Engineering Scope

### 1. Transactional Source-to-Pay Workflow
- **Purchase Requests & Approvals**: Department-scoped requests routed to direct-report managers with segregation-of-duties (SoD) checks so requesters cannot approve their own spend.
- **RFQs & Supplier Quotes**: Convert approved requests into RFQs, invite vendors, record itemized quotes, and award a winning quote while rejecting competing bids atomically.
- **Purchase Orders & Goods Receipts**: PO issuance locks the target `Budget` row (`SELECT ... FOR UPDATE`) to verify remaining funds and increment `committedCents`. Partial or full Goods Receipt Notes (GRNs) lock the PO row before updating received quantities.
- **Integer Money Accounting**: Monetary amounts are stored as `BIGINT` integer cents to avoid floating-point rounding drift; quantities use `DECIMAL(18,4)`.

### 2. Deterministic 7-Category 3-Way Match Engine
Reconciles **Purchase Orders (PO)**, **Goods Receipt Notes (GRN)**, and **Vendor Invoices** in `apps/api/src/modules/match-audit/match-engine.ts`:
- **Quantity Variances**: Invoiced quantity exceeding received quantity (`Invoiced > GRN`), exceeding ordered quantity (`Invoiced > PO`), or warehouse over-delivery (`GRN > PO`).
- **Unit Price Tolerances**: Configurable warning (`> 2%`) and critical (`> 5%`) thresholds with fair-payable and prevented-overbilling totals.
- **Tax & Arithmetic Integrity**: Verifies line extensions, subtotals, gross totals, and effective tax rate deviation against the PO.
- **Duplicate Billing**: Normalized invoice-stem matching (e.g., `-DUP` / `-A` resubmissions) and identical vendor/amount submissions within 14 days.
- **Split-PO Detection**: Flags multiple POs issued to the same vendor just below single-order approval thresholds within a 7-day rolling window.
- **Vendor Master Compliance**: Checks missing Tax IDs on material spend, unverified bank accounts, and inactive suppliers.
- **Governance & SoD**: Flags PO self-approval, missing approver references, retroactive POs (`Invoice Date < PO Issue Date`), and weekend execution.

The `MatchAuditService` delegates database context loading and transient disconnect retries (`match-audit-db.helper.ts`), response formatting and KPI aggregation (`match-audit-presenter.ts`), and transactional finance decisions (`match-audit-decision.helper.ts`) into focused modules.

### 3. Optional AI Assistance with Deterministic Fallback
- **Model Fallback Chain**: When `GEMINI_API_KEY` is configured, invoice narratives, OCR extraction (`POST /api/match-audit/extract-invoice`), and the grounded Audit Copilot (`POST /api/match-audit/:id/copilot`) cascade through `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine` on timeouts, `429` rate limits, or Zod schema failures.
- **Strict Grounding & Validation**: Uploaded OCR files (`<= 5 MB`) undergo magic-byte inspection (`%PDF-`, PNG, JPEG) and MIME allowlist checks. LLM outputs are parsed against Zod schemas, and prompt-injection patterns on the Copilot endpoint are refused deterministically.

### 4. Async Batch Audit Queue & Observability
- **BullMQ + Graceful Fallback**: `POST /api/match-audit/batch-jobs` queues multi-invoice re-audits via BullMQ + Redis 7. When `REDIS_URL` is unset or unreachable, `BatchAuditQueueService` falls back to an in-process async runner that preserves the same polling contract (`GET /api/match-audit/batch-jobs/:jobId`) and tenant isolation (`404` on cross-tenant lookups).
- **Operational Telemetry**: End-to-end `x-request-id` correlation headers (CRLF-sanitized), structured JSON request logging, `/health` liveness, `/health/ready` dependency readiness probe, Admin-only `/api/audit/system-health`, and optional Sentry envelope reporting (`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`).

---

## System Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js 16 App Router (apps/web)"]
    UI["Procurement & Budget Views"]
    AuditUI["3-Way Match Matrix · OCR Modal · Copilot Drawer"]
    DemoBar["Demo Sandbox & RBAC Role Switcher"]
  end

  subgraph API["NestJS 11 Modular Monolith (apps/api)"]
    MW["RequestIdMiddleware · Helmet · CORS · ValidationPipe"]
    Guards["JwtGuard · RolesGuard · RateLimitGuard"]
    S2P["PR -> RFQ -> PO -> GRN -> Invoice Modules"]
    Audit["MatchAuditService + DB / Presenter / Decision Helpers"]
    Engine["Deterministic 7-Category Match Engine"]
    Queue["BatchAuditQueueService (BullMQ / In-Process Fallback)"]
    AI["GeminiClientService (Fallback Chain + Zod Validation)"]
  end

  subgraph Infra["Persistence & Services"]
    PG[("PostgreSQL 16 + Prisma")]
    Redis[("Redis 7 (Optional)")]
    Storage[("S3 / Local Object Storage")]
  end

  UI -->|"REST + Bearer JWT + HttpOnly Cookie"| MW
  AuditUI --> MW
  DemoBar --> MW
  MW --> Guards
  Guards --> S2P
  Guards --> Audit
  Guards --> Queue
  Audit --> Engine
  Audit --> AI
  Queue --> Audit
  Queue -.-> Redis
  S2P -->|"Row-Locked Transactions"| PG
  Audit -->|"InvoiceMatchAudit + AuditLog"| PG
  S2P --> Storage
```

---

## Architecture Decisions & Trade-offs

| Decision | Rationale | Trade-off |
| --- | --- | --- |
| **NestJS modular monolith over microservices** | Procurement state transitions (PO issuance + budget lock, GRN updates, invoice approval + commitment release) require single-database ACID transactions. | Modules share one runtime process and deployment unit; horizontal scaling scales the entire API rather than individual domains. |
| **Shared PostgreSQL schema with `organizationId` scoping** | Simplifies migrations, connection pooling, and cross-module Prisma queries for a multi-tenant app. | Tenant isolation relies on disciplined service-layer `organizationId` predicates and automated tests rather than separate per-tenant databases or PostgreSQL RLS. |
| **Deterministic rules engine first, LLM second** | Financial variance scores, prevented-overbilling amounts, and SoD flags must be reproducible and auditable even without external AI availability. | Deterministic templates produce less varied prose than live LLM summaries when running without `GEMINI_API_KEY`. |
| **In-process fallback when Redis is unavailable** | Keeps local development, CI, and single-instance deployments functional without requiring Redis as a hard boot dependency. | In-process batch jobs are ephemeral and bound to a single Node.js instance; production multi-replica deployments should provide `REDIS_URL`. |
| **Bounded list queries (`take: 100–150`)** | Prevents unbounded table scans and keeps dashboard/audit overview responses predictable. | High-volume tenants would eventually need cursor-based pagination and server-side filtering across all list endpoints. |

---

## Known Limitations

- **Single-process rate limiting**: `RateLimitGuard` tracks sliding windows in memory per API instance. Multi-replica deployments should place a Redis-backed limiter or edge WAF in front of the API.
- **No SSO/OIDC or MFA**: Authentication supports email/password + JWT access tokens (`15m`) + rotating `HttpOnly` refresh cookies (`14d`), without enterprise SSO/SCIM or per-user 2FA.
- **Serverless database cold starts**: On managed serverless PostgreSQL tiers, the first request after an idle period can hit a transient socket close before reconnecting; `match-audit-db.helper.ts` retries transient Prisma disconnects (`P1001`/`P1002`/`P1017`/`P2024`), and `/health/ready` reports `503` until the connection succeeds.
- **No attachment malware scanning**: Uploaded files are validated by magic bytes, MIME allowlist, extension, and size cap, but are not scanned by an external antivirus service.
- **Procurement spend control, not a general ledger**: Budget commitments and verified spend track operational procurement approvals rather than double-entry accounting or ERP payment settlement.

---

## Security Summary

- **Auth & Sessions**: `bcryptjs` password hashes, short-lived JWT access tokens (`15m`), and opaque rotating refresh tokens stored as HMAC-SHA256 hashes in PostgreSQL and delivered via `HttpOnly` cookies.
- **Tenant & Role Boundaries**: `JwtGuard` + `RolesGuard` enforce `EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, and `ADMIN` permissions; every read/write and batch job lookup scopes to the JWT's `organizationId`.
- **Demo Sandbox Isolation**: `POST /api/demo/switch-role` and `POST /api/demo/reset` check `Organization.isDemo === true` under `SELECT ... FOR UPDATE` and reject non-demo organizations with `403 Forbidden`.
- **Input & Upload Defense**: Global NestJS `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), `512kb` JSON body limit, magic-byte upload checks (`5 MB` OCR / `10 MB` attachments), path-traversal checks, and strict CSP/HSTS/Helmet headers.
- **Dependency Hygiene**: `npm audit --omit=dev` reports **0 production vulnerabilities** across root and workspace packages.

Additional details live in [SECURITY.md](SECURITY.md), [docs/architecture.md](docs/architecture.md), [docs/database.md](docs/database.md), [docs/api.md](docs/api.md), and [docs/security.md](docs/security.md).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Web** | Next.js 16.5 (App Router, Turbopack), React 19, TypeScript 5.8, Tailwind CSS, TanStack Query v5 |
| **API** | NestJS 11.2, TypeScript 5.8, Prisma 6.16, JWT + Cookie Auth, `class-validator`, Zod v4, Helmet, Swagger (`/docs`) |
| **Data & Queue** | PostgreSQL 16, Redis 7 + BullMQ 5 (with in-process fallback), S3-compatible or local file storage |
| **Optional AI** | Google Gemini API (`gemini-4-hydrogen` fallback chain) + deterministic engine |
| **Testing & CI** | Jest 30, Supertest, React Testing Library, Playwright, GitHub Actions CI |

---

## Quick Start

### Option 1: Docker Compose

```bash
docker compose up --build
```

- **Web**: `http://localhost:3000`
- **API & Swagger**: `http://localhost:4000/docs`
- **Readiness Probe**: `http://localhost:4000/health/ready`

### Option 2: Local Node.js Development

Prerequisites: **Node.js 22+**, **PostgreSQL 16+** (and optionally **Redis 7**).

```bash
npm install
cp .env.example .env
node scripts/generate-secrets.mjs

npm run db:generate
npm run db:deploy

npm --workspace apps/api run start:dev
npm --workspace apps/web run dev
```

---

## Environment Variables

All keys match [`.env.example`](.env.example):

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
| `ALLOW_PUBLIC_REGISTRATION` | API | `true` | Toggle self-service `/register` workspace creation |
| `STORAGE_DRIVER` | API | `local` | Attachment driver (`local` or `s3`) |
| `S3_REGION` / `S3_BUCKET` / `S3_ENDPOINT` | API | `ap-southeast-1` / `procureflow` | S3-compatible bucket config when `STORAGE_DRIVER=s3` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | API | *(empty)* | S3 credentials when `STORAGE_DRIVER=s3` |
| `GEMINI_API_KEY` | API | *(empty)* | Optional Gemini API key (falls back deterministically when omitted) |
| `GEMINI_MODEL` | API | `gemini-4-hydrogen` | Primary Gemini model in the fallback chain |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | API / Web | *(empty)* | Optional Sentry error telemetry |
| `NEXT_PUBLIC_API_URL` | Web | `http://localhost:4000` | Public API base URL for Next.js client requests |
| `NEXT_PUBLIC_CURRENCY` | Web | `IDR` | Display currency code |

---

## Testing & Verification

```bash
node scripts/preflight.mjs                  # Static import graph & web API client contract check
npm run lint                                # ESLint across apps/api and apps/web
npm run typecheck                           # TypeScript strict check across workspaces
npm test                                    # 51 unit tests (47 API Jest + 4 Web RTL)
npm run build                               # Production NestJS + Next.js builds
npm --workspace apps/api run test:e2e       # 3 Supertest E2E suites against PostgreSQL + Redis (runs in CI)
npm --workspace apps/web run test:e2e       # Playwright browser E2E suite (desktop + mobile)
npm audit --omit=dev                        # Production dependency vulnerability check
```

---

## License

Released under the [MIT License](LICENSE).
