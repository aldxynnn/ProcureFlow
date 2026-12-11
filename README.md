<div align="left">
  <img src="apps/web/public/procureflow-wordmark.svg" alt="ProcureFlow — Procurement & 3-Way Match Control" height="46" />
  <p><strong>Enterprise multi-tenant Source-to-Pay, Spend Governance, and Gemini 4 AI 3-Way Match &amp; Anomaly Audit platform.</strong></p>
</div>

[![Live Demo](https://img.shields.io/badge/Live%20Demo-procureflow--hq.vercel.app-0F172A?style=flat-square&logo=vercel&logoColor=white)](https://procureflow-hq.vercel.app)
[![ProcureFlow CI](https://img.shields.io/github/actions/workflow/status/aldxynnn/ProcureFlow/ci.yml?branch=main&style=flat-square&label=CI%20Pipeline)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/Release-v2.0.0-0F172A?style=flat-square)](https://github.com/aldxynnn/ProcureFlow/releases/tag/v2.0.0)
[![Tests](https://img.shields.io/badge/Tests-46%20Unit%20%2B%20E2E-16A34A?style=flat-square)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Gemini 4 AI](https://img.shields.io/badge/AI-Gemini%204%20Hydrogen-2563EB?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-0F172A?style=flat-square&logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-11.2-0F172A?style=flat-square&logo=nestjs)](https://nestjs.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20Prisma-0F172A?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat-square)](LICENSE)

> **Instant Evaluator Experience:** Open **[procureflow-hq.vercel.app](https://procureflow-hq.vercel.app)** and click **Try Live Demo (One-Click)** — zero signup, zero email verification, and zero credentials required. Test the full **AI OCR PDF upload → Instant 3-Way Match Preview**, **Interactive AI Audit Copilot**, **Async Batch Audit Queue**, and live **RBAC role switching** across **Admin**, **Finance Approver**, **Procurement**, **Manager**, and **Requester** in an isolated enterprise sandbox.

---

## Product Tour

| Executive Overview & Spend Control | AI 3-Way Match & Anomaly Audit |
| --- | --- |
| ![Executive Overview Dashboard](docs/screenshots/dashboard.png)<br />*Quantix Obsidian & Coral command workspace with smoked-graphite KPI & Action Queue cards, live vendor spend share, matte obsidian budget control table, and interactive invoice audit bar chart.* | ![AI 3-Way Match and Anomaly Audit](docs/screenshots/ai-three-way-match.png)<br />*High-density exception queue, inline PO ↔ GRN ↔ Invoice reconciliation tape, linear risk meter (`0–100`), anomaly flags, and safety-first finance controls.* |

| Multimodal Invoice OCR & AI Audit Copilot | Purchase Orders & Goods Receipt Execution |
| --- | --- |
| ![Multimodal Invoice OCR and Audit Copilot](docs/screenshots/ai-ocr-copilot.png)<br />*One-click sample anomaly PDF OCR extraction via `gemini-4-hydrogen` with per-field confidence scores, instant 3-way variance preview, and editable PO line mapping.* | ![Procurement Workflow and Purchase Orders](docs/screenshots/procurement-workflow.png)<br />*Master-detail PO register and selected order workbench with segregation-of-duties approval, delivery balance tracking, and partial/full GRN capture.* |

| One-Click Demo & Multi-Tenant Sign-In | Self-Service Workspace Provisioning |
| --- | --- |
| ![One-Click Demo Login](docs/screenshots/demo-login.png)<br />*Single-viewport Quantix dual-tone sign-in with an interactive 3-Way Match specimen (`Anomaly Hold` / `Clean Match`), 5-role RBAC scope explorer, Light/Dark toggle, and one-click sandbox entry.* | ![Workspace Registration and Live Tenant Blueprint](docs/screenshots/workspace-register.png)<br />*Structured 3-step multi-tenant onboarding (`Organization`, `Administrator`, `Initial department`) paired with a real-time matte obsidian Tenant Blueprint and readiness dot-track gauge.* |

---

## What's New in v2.0 Golden Release

- **Live Gemini 4 AI Suite with Multi-Model Fallback Chain**: Defaults to `gemini-4-hydrogen` with automatic failover on `429`/rate-limit, timeout, schema validation error, or transient failure:
  `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine`.
- **Multimodal Invoice PDF/Image OCR (`POST /api/match-audit/extract-invoice`)**: Accepts PDF, PNG, and JPG up to `5 MB` with strict magic-byte + MIME verification. Extracts structured invoice metadata, line items, taxes, totals, and per-field confidence scores, runs an instant **3-Way Match Variance & Risk Preview**, and provides a one-click **"Test with Sample Anomaly Invoice PDF"** and **"Save & Run Audit"** flow.
- **Interactive AI Audit Copilot (`POST /api/match-audit/:id/copilot`)**: Tenant-scoped, RBAC-enforced, prompt-injection-guarded copilot grounded strictly in the selected invoice's PO, GRN, variance findings, vendor anomaly history, and immutable audit trail — featuring 3 one-click starter chips, **Copy to Clipboard**, and subtle active engine status.
- **Async Background Batch Audit Queue (`POST /api/match-audit/batch-jobs`, `GET /api/match-audit/batch-jobs/:jobId`)**: Powered by BullMQ + Redis with a graceful **in-process async fallback** preserving the exact API contract (`queued` → `processing` → `completed` / `failed`, `progress`, `processedCount`) when `REDIS_URL` is absent or unreachable.
- **Production Observability & Telemetry**: End-to-end `x-request-id` correlation headers across Next.js ↔ NestJS, structured single-line JSON request logs (`timestamp`, `level`, `requestId`, `method`, `path`, `statusCode`, `durationMs`, `orgId`), public `/health/ready` readiness probe, Admin-only `/api/audit/system-health` dashboard panel, and zero-overhead optional Sentry hooks (`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`).

---

## Core Capabilities

### 1. Deterministic 7-Category 3-Way Match & Anomaly Engine
Reconciles **Purchase Orders (PO)** ↔ **Goods Receipt Notes (GRN)** ↔ **Vendor Invoices** across:
- **Quantity Variances**: Unreceived partial-delivery overbilling (`Invoiced > GRN`), unauthorized excess billing (`Invoiced > PO`), and warehouse over-delivery (`GRN > PO`).
- **Unit Price & Subtotal Tolerances**: Configurable tolerance bands (`> 2%` warning, `> 5%` critical inflation) with exact fair-payable and prevented-overbilling calculations.
- **Tax & Arithmetic Integrity**: Verifies extended line sums, header subtotals, gross totals, and effective tax rate deviations against contracted PO terms.
- **Duplicate Billing Detection**: Normalized invoice stem collisions (e.g., `-DUP` / `-A` resubmissions) and identical vendor + amount submissions within a 14-day window.
- **Split-PO Threshold Evasion**: Identifies multiple POs issued to the same supplier just below single-order approval limits within a 7-day rolling window.
- **Supplier Master Compliance**: Flags missing Tax IDs (NPWP) on material spend, unverified beneficiary bank accounts, and suspended vendor records.
- **Governance & Segregation of Duties (SoD)**: Detects PO self-approval, missing approver sign-offs, retroactive POs (`Invoice Date < PO Issue Date`), and off-hours weekend execution.

Outputs a normalized **Risk Score (`0–100`)**, severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), match classification (`MATCHED`, `PARTIAL_VARIANCE`, `MISMATCH`, `FLAGGED`), and recommended action (`APPROVE`, `HOLD_FOR_REVIEW`, `DISPUTE_VENDOR`), backed by **CSV Export** and **Printable Audit Reports**.

### 2. Zero-Friction One-Click Demo Mode
- **Single-Click Entry**: Evaluators enter a pre-seeded enterprise tenant (*Meridian Global Manufacturing*) directly from the login screen.
- **Instant Live RBAC Switcher**: Toggle across `ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, and `EMPLOYEE` (`Requester`) in real time using signed JWT sessions.
- **Curated Enterprise Scenarios**: Pre-populated with clean 3-way matches plus high-value anomalies (`+18%` unit price inflation, over-billed partial HSM delivery, duplicate license invoice, split-PO freight evasion) and a bundled `sample-anomaly-invoice.pdf` for 1-click OCR testing.
- **Cryptographic Sandbox Isolation**: Role-switching and transactional **Reset Demo Data** enforce `Organization.isDemo = true` with PostgreSQL `FOR UPDATE` row locks, isolating real customer tenants (`403 Forbidden`).

### 3. Transactional Source-to-Pay Lifecycle
- **Demand & Approval Routing**: Department-scoped purchase requests with direct-report manager approval workflows, status filters, search, and SoD enforcement.
- **Competitive Sourcing (RFQs)**: Convert approved requests into RFQs, invite approved suppliers, compare line-item quotations, and award winning bids.
- **Row-Locked Budget Control**: PostgreSQL `SELECT ... FOR UPDATE` locks commit funds upon PO issuance and transition committed spend to verified spend upon invoice approval.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js 16 App Router (apps/web)"]
    UI["Enterprise UI · tabular-nums · Filters"]
    DemoBar["One-Click Demo & Live RBAC Switcher"]
    OcrModal["Invoice OCR Upload Modal + Sample PDF"]
    AuditUI["3-Way Match Matrix · Progress Bar · Copilot Drawer"]
  end

  subgraph API["NestJS 11 Modular Monolith (apps/api)"]
    MW["x-request-id · JSON Logs · Helmet + CSP"]
    Guards["JwtGuard · RolesGuard · RateLimitGuard"]
    S2P["PR -> RFQ -> Quote -> PO -> GRN -> Invoice"]
    Engine["Deterministic 7-Category 3-Way Match Engine"]
    Queue["Batch Audit Queue (BullMQ / In-Process Fallback)"]
    Health["/health/ready & Admin /api/audit/system-health"]
    subgraph AI["Gemini 4 Fallback Chain (Zod Validated)"]
      G4["gemini-4-hydrogen"]
      G38["gemini-3.8-flash"]
      G35["gemini-3.5-flash-lite"]
      DET["deterministic-engine"]
      G4 -->|"429 / timeout"| G38 -->|"429 / timeout"| G35 -->|"fallback"| DET
    end
  end

  subgraph Data["Persistence & Optional Telemetry"]
    PG[("PostgreSQL 16 + Prisma ORM")]
    Redis[("Redis 7 / BullMQ (Optional)")]
    S3[("S3 / Local Object Storage")]
    Sentry["Sentry Envelope Hook (Optional)"]
  end

  UI -->|"REST + x-request-id + HttpOnly Cookie"| MW
  DemoBar -->|"Isolated isDemo Session"| MW
  OcrModal -->|"Multipart PDF/PNG/JPG <= 5MB"| MW
  AuditUI -->|"Batch Jobs · Copilot · Decisions"| MW
  MW --> Guards
  Guards --> S2P
  Guards --> Engine
  Guards --> Queue
  Guards --> Health
  Engine --> AI
  Queue --> Engine
  Queue -.-> Redis
  S2P -->|"Row-Locked Transactions"| PG
  Engine -->|"InvoiceMatchAudit + AuditLog"| PG
  S2P --> S3
  MW -.->|"5xx when SENTRY_DSN set"| Sentry
```

---

## Security Hardening Summary

| Control Domain | Implementation Details |
| --- | --- |
| **Authentication** | Short-lived signed JWT access tokens (`15m`) paired with rotating `HttpOnly` HMAC-SHA256 hashed refresh tokens stored in PostgreSQL with revocation on logout/deactivation. |
| **RBAC & Tenant Isolation** | Every query and async batch job lookup is scoped strictly by `organizationId` from verified JWT claims (cross-tenant job/invoice probes return `404`). `RolesGuard` enforces strict separation across `EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, and `ADMIN`. |
| **Demo Sandbox Boundary** | `POST /api/demo/switch-role` and `POST /api/demo/reset` verify `Organization.isDemo === true` (`FOR UPDATE`) and reject non-demo tenants with `403 Forbidden`. |
| **File Upload Defense** | Strict magic-byte signature verification (`%PDF-`, PNG, JPEG) + MIME allowlist + `5 MB` OCR cap (`10 MB` attachments) + filename sanitization + resolved path-traversal boundary checks. |
| **AI & Prompt-Injection Guardrails** | `GEMINI_API_KEY` is read strictly from env vars and sent via `x-goog-api-key` header (never query string or logs). Strict `zod` output schema validation, control-character sanitization, and prompt-injection refusal guardrails on OCR & Copilot endpoints. |
| **DTO & Input Validation** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), `@MaxLength`, `@ArrayMaxSize`, `@Min` / `@Max` numeric bounds across all endpoints, `512kb` JSON cap, and parameterized Prisma queries. |
| **HTTP Security Headers** | Enforced on both Next.js (`next.config.ts`) and NestJS (`main.ts` + Helmet): `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and disabled `X-Powered-By`. |
| **Rate Limiting & Telemetry** | Sliding-window per-IP rate limiting (`429` + `Retry-After`) across auth, setup, demo, attachments, OCR (`15/min`), Copilot (`25/min`), single audit (`30/min`), and batch jobs (`12/min`). Sanitized `x-request-id` prevents CRLF/log injection. |
| **Dependency & Secrets Hygiene** | Zero hardcoded secrets, zero tracked `.env` files, and **`0` npm vulnerabilities** across root and all workspaces. |

See [SECURITY.md](SECURITY.md), [docs/security.md](docs/security.md), and [docs/architecture.md](docs/architecture.md) for the vulnerability disclosure policy, threat model, and module architecture.

---

## Tech Stack

| Layer | Stack |
| --- | --- |
| **Frontend** | Next.js 16.5 (App Router, Turbopack), React 19, TypeScript 5.8, Tailwind CSS, TanStack Query v5 |
| **Backend** | NestJS 11.2, TypeScript 5.8, JWT / Cookie Auth, `class-validator`, Zod v4, Helmet, Swagger (`/docs`) |
| **Database** | PostgreSQL 16+, Prisma ORM 6.16 |
| **AI Suite** | Google Gemini API (`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite`) + deterministic PDF/audit fallback |
| **Async & Storage** | BullMQ 5 + Redis 7 (with in-process async fallback), S3-compatible object storage or local disk adapter |
| **Observability** | `x-request-id` correlation headers, structured JSON request logs, `/health/ready`, optional Sentry hooks |
| **Quality & CI** | Jest 30, Supertest, React Testing Library, Playwright, GitHub Actions CI |

---

## Quick Start

### Option 1: Docker Compose (Full Stack)

```bash
docker compose up --build
```

- **Web App**: `http://localhost:3000` (click **Try Live Demo (One-Click)** or **Create a workspace**)
- **API & Swagger Docs**: `http://localhost:4000/docs`
- **Readiness Probe**: `http://localhost:4000/health/ready`

### Option 2: Local Node.js Development

Prerequisites: **Node.js 22+**, **PostgreSQL 16+** (and optionally **Redis 7**).

```bash
npm install
cp .env.example .env
node scripts/generate-secrets.mjs

# Generate Prisma client and apply migrations
npm run db:generate
npm run db:deploy

# Start NestJS API (port 4000) and Next.js Web (port 3000)
npm --workspace apps/api run start:dev
npm --workspace apps/web run dev
```

---

## Environment Variables

All variables match [`.env.example`](.env.example):

| Variable | Scope | Default / Example | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | API / Web | `development` | Runtime environment (`development`, `test`, `production`) |
| `API_PORT` / `PORT` | API | `4000` | HTTP listening port (`PORT` takes precedence on PaaS hosts) |
| `WEB_PORT` | Web | `3000` | Next.js server port |
| `DATABASE_URL` | API | `postgresql://procureflow:...@localhost:5432/procureflow?schema=public` | PostgreSQL connection string |
| `REDIS_URL` | API | `redis://localhost:6379` | Optional; leave empty to use graceful in-process async batch audit fallback |
| `JWT_SECRET` | API | — | Required signing secret for short-lived access tokens |
| `JWT_REFRESH_SECRET` | API | — | Required HMAC secret for rotating refresh token hashes |
| `ACCESS_TOKEN_TTL` | API | `15m` | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | API | `14` | Refresh token cookie & DB validity in days |
| `FRONTEND_ORIGIN` | API | `http://localhost:3000` | Comma-separated allowed CORS origins (`FRONTEND_URL` is also merged if set) |
| `COOKIE_SECURE` | API | `false` | Set `true` in HTTPS production deployments |
| `COOKIE_SAME_SITE` | API | `lax` | Set `none` when frontend and API run on separate HTTPS origins |
| `COOKIE_DOMAIN` | API | *(empty)* | Optional cookie domain override |
| `ALLOW_PUBLIC_REGISTRATION` | API | `true` | Allow self-service `/register` workspace creation |
| `STORAGE_DRIVER` | API | `local` | Attachment storage driver (`local` or `s3`) |
| `S3_REGION` / `S3_BUCKET` / `S3_ENDPOINT` | API | `ap-southeast-1` / `procureflow` | S3-compatible bucket settings when `STORAGE_DRIVER=s3` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | API | *(empty)* | S3 credentials when `STORAGE_DRIVER=s3` |
| `GEMINI_API_KEY` | API | *(empty)* | Optional Google Gemini API key for live multimodal OCR, Audit Copilot & narratives (falls back deterministically when omitted) |
| `GEMINI_MODEL` | API | `gemini-4-hydrogen` | Primary Gemini model (auto-fallback chain: `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine`) |
| `SENTRY_DSN` | API | *(empty)* | Optional Sentry DSN for server 5xx telemetry (zero overhead when unset) |
| `NEXT_PUBLIC_SENTRY_DSN` | Web | *(empty)* | Optional Sentry DSN for client error boundary telemetry (zero overhead when unset) |
| `NEXT_PUBLIC_API_URL` | Web | `http://localhost:4000` | Public NestJS API base URL consumed by the Next.js frontend |
| `NEXT_PUBLIC_CURRENCY` | Web | `IDR` | Display currency code |
| `LOG_LEVEL` | API | `info` | Application log verbosity |

---

## Testing & Verification

```bash
node scripts/preflight.mjs                  # Static import graph & API client contract check
npm run lint                                # ESLint across apps/api and apps/web (0 errors, 0 warnings)
npm run typecheck                           # TypeScript strict check across workspaces (0 errors)
npm test                                    # Unit suites (OCR, Gemini 4 fallback, Copilot, Queue, RBAC, Correlation IDs, UI)
npm run build                               # Production builds for NestJS and Next.js
npm --workspace apps/api run test:e2e       # Supertest + PostgreSQL end-to-end API, OCR, Copilot, Queue & RBAC tests
npm --workspace apps/web run test:e2e       # Playwright headless browser E2E suite (desktop + mobile)
npm audit                                   # Dependency vulnerability audit (0 vulnerabilities)
```

---

## License

Released under the [MIT License](LICENSE).
