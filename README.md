<div align="left">
  <img src="apps/web/public/procureflow-wordmark.svg" alt="ProcureFlow — Procurement & 3-Way Match Control" height="46" />
  <p><strong>Enterprise multi-tenant Source-to-Pay, Spend Governance, and AI 3-Way Match &amp; Anomaly Audit platform.</strong></p>
</div>

[![Live Demo](https://img.shields.io/badge/Live%20Demo-procure--flow--ivory.vercel.app-0B3B4E?style=flat-square&logo=vercel&logoColor=white)](https://procure-flow-ivory.vercel.app)
[![ProcureFlow CI](https://img.shields.io/github/actions/workflow/status/aldxynnn/ProcureFlow/ci.yml?branch=main&style=flat-square&label=CI%20Pipeline)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-0f172a?style=flat-square&logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-11.2-0f172a?style=flat-square&logo=nestjs)](https://nestjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20Prisma-0B3B4E?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e?style=flat-square)](LICENSE)

> **Instant Evaluator Experience:** Open **[procure-flow-ivory.vercel.app](https://procure-flow-ivory.vercel.app)** and click **Try Live Demo (One-Click)** — zero signup, zero email verification, and zero manual credentials required. Switch live between **Admin**, **Finance Approver**, **Procurement**, **Manager**, and **Requester** roles in an isolated enterprise sandbox.

---

## Product Tour

| Executive Overview & Spend Control | AI 3-Way Match & Anomaly Audit |
| --- | --- |
| ![Executive Overview Dashboard](docs/screenshots/dashboard.png)<br />*Role-scoped executive overview with real-time KPIs, budget utilization, and live Demo Mode RBAC switcher.* | ![AI 3-Way Match and Anomaly Audit](docs/screenshots/ai-three-way-match.png)<br />*Side-by-side PO ↔ GRN ↔ Invoice line reconciliation, risk score gauge (`0–100`), anomaly flags, and vendor dispute memo generator.* |

| Purchase Orders & Goods Receipt Execution | One-Click Demo & Multi-Tenant Sign-In |
| --- | --- |
| ![Procurement Workflow and Purchase Orders](docs/screenshots/procurement-workflow.png)<br />*End-to-end PO lifecycle with segregation-of-duties approval, budget commitment locks, and partial/full GRN capture.* | ![One-Click Demo Login](docs/screenshots/demo-login.png)<br />*Geometric brand identity with zero-friction One-Click Live Demo entry alongside isolated workspace onboarding.* |

---

## Core Capabilities

### 1. AI Invoice/PO Anomaly & 3-Way Match Audit
- **Deterministic 7-Category 3-Way Match Engine**: Reconciles **Purchase Orders (PO)** ↔ **Goods Receipt Notes (GRN)** ↔ **Vendor Invoices** across:
  - **Quantity Variances**: Detects unreceived partial-delivery overbilling (`Invoiced Qty > Received GRN Qty`), unauthorized excess billing (`Invoiced Qty > Ordered PO Qty`), and warehouse over-delivery (`GRN > PO`).
  - **Unit Price & Subtotal Tolerances**: Configurable tolerance bands (`> 2%` warning, `> 5%` critical inflation) with exact fair-payable and prevented-overbilling calculations.
  - **Tax & Arithmetic Integrity**: Verifies extended line sums, header subtotals, gross totals, and effective tax rate deviations against contracted PO terms.
  - **Duplicate Billing Detection**: Catches normalized invoice number stem collisions (e.g., `-DUP` / `-A` resubmissions) and identical vendor + amount submissions within a 14-day window.
  - **Split-PO Threshold Evasion**: Identifies multiple POs issued to the same supplier just below single-order approval limits within a 7-day rolling window.
  - **Supplier Master Compliance**: Flags missing Tax IDs (NPWP) on material spend, unverified beneficiary bank accounts, and suspended vendor records.
  - **Governance & Segregation of Duties (SoD)**: Detects PO self-approval, missing approver sign-offs, retroactive POs (`Invoice Date < PO Issue Date`), and off-hours weekend execution.
- **Normalized Risk Scoring (`0–100`)**: Outputs severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), match classification (`MATCHED`, `PARTIAL_VARIANCE`, `MISMATCH`, `FLAGGED`), and recommended control action (`APPROVE`, `HOLD_FOR_REVIEW`, `DISPUTE_VENDOR`).
- **AI Narrative & Resilient Fallback Layer**: Integrates Google Gemini (`GEMINI_API_KEY`) to synthesize executive summaries, root-cause breakdowns, and ready-to-send vendor dispute notices — automatically falling back to a rich deterministic audit narrative engine when no API key is configured or rate limits occur.
- **One-Click Finance Controls & Reporting**: Execute **Approve**, **Hold**, or **Flag & Generate Dispute Note** actions backed by append-only audit logs, plus instant **CSV Export** and **Printable Audit Reports**.

### 2. Zero-Friction One-Click Demo Mode
- **Single-Click Entry**: Evaluators enter a pre-seeded enterprise tenant (*Meridian Global Manufacturing*) straight from the login screen.
- **Instant Live RBAC Switcher**: Toggle across `ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, and `EMPLOYEE` (`Requester`) in real time using signed JWT sessions to verify UI and API permission boundaries live.
- **Curated Enterprise Scenarios**: Pre-populated with clean 3-way matched transactions alongside intentional high-value anomalies (`+18%` unit price inflation, over-billed partial HSM delivery, duplicate license invoice submission, and split-PO freight threshold evasion).
- **Cryptographic Sandbox Isolation**: Demo role-switching and transactional **Reset Demo Data** operations enforce `Organization.isDemo = true` with row-level `FOR UPDATE` locks, guaranteeing zero mutation risk to real customer tenants.

### 3. Transactional Source-to-Pay Lifecycle
- **Demand & Approval Routing**: Department-scoped purchase requests with direct-report manager approval workflows and SoD enforcement.
- **Competitive Sourcing (RFQs)**: Convert approved requests into RFQs, invite approved suppliers, compare line-item quotations, and award winning bids.
- **Row-Locked Budget Control**: PostgreSQL `SELECT ... FOR UPDATE` locks commit funds upon PO issuance and transition committed spend to verified spend upon invoice approval.

---

## System & 3-Way Match Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js 16 App Router (apps/web)"]
    UI["Enterprise UI & Tabular-Nums Design System"]
    DemoBar["One-Click Demo & Live RBAC Switcher"]
    AuditUI["AI 3-Way Match Matrix & Risk Drawer"]
  end

  subgraph API["NestJS 11 Modular Monolith (apps/api)"]
    Guards["JwtGuard + RolesGuard + RateLimitGuard"]
    S2P["PR -> RFQ -> Quote -> PO -> GRN -> Invoice"]
    Engine["Deterministic 3-Way Match & Anomaly Engine"]
    Narrative["Gemini AI Narrative + Deterministic Fallback"]
  end

  subgraph Data["Persistence & Infrastructure"]
    PG[("PostgreSQL 16 + Prisma ORM")]
    Redis[("Redis / BullMQ (Optional)")]
    S3[("S3 / Local Object Storage")]
  end

  UI -->|"REST + HttpOnly Refresh Cookie"| Guards
  DemoBar -->|"Isolated isDemo Session"| Guards
  AuditUI -->|"Batch / Single Audit & Decisions"| Guards
  Guards --> S2P
  Guards --> Engine
  Engine --> Narrative
  S2P -->|"Row-Locked Transactions"| PG
  Engine -->|"InvoiceMatchAudit + Immutable AuditLog"| PG
  S2P -.-> Redis
  S2P --> S3
```

---

## Security Hardening Summary

| Control Domain | Implementation Details |
| --- | --- |
| **Authentication** | Short-lived signed JWT access tokens (`15m` default) paired with rotating `HttpOnly` HMAC-SHA256 hashed refresh tokens stored in PostgreSQL with revocation on logout/deactivation. |
| **RBAC & Tenant Isolation** | Every query is scoped by `organizationId` from verified JWT claims. `RolesGuard` + service-level guards enforce strict separation across `EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, and `ADMIN` (blocking self-approval and cross-role privilege escalation). |
| **Demo Sandbox Boundary** | `POST /api/demo/switch-role` and `POST /api/demo/reset` verify `Organization.isDemo === true` in PostgreSQL (`FOR UPDATE`) and reject non-demo tenants with `403 Forbidden`. |
| **Input Validation & Injection Defense** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), strict `@MaxLength` / `@ArrayMaxSize` DTO bounds, `512kb` JSON payload cap, and parameterized Prisma queries. |
| **HTTP Security Headers** | Enforced on both Next.js (`next.config.ts`) and NestJS (`helmet`): `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`. |
| **Rate Limiting** | Sliding-window IP rate limiting (`RateLimitGuard` returning `429` + `Retry-After`) protecting `/api/auth/*`, `/api/setup/*`, `/api/demo/*`, and `/api/match-audit/*` endpoints. |
| **Dependency Hygiene** | Audited dependency tree (`npm audit`: **0 vulnerabilities** across critical, high, moderate, and low severities). |

---

## Tech Stack

| Layer | Stack |
| --- | --- |
| **Frontend** | Next.js 16.5 (App Router), React 19, TypeScript 5.8, Tailwind CSS, TanStack Query v5 |
| **Backend** | NestJS 11.2, TypeScript 5.8, JWT / Cookie Auth, `class-validator`, Helmet, OpenAPI / Swagger (`/docs`) |
| **Database** | PostgreSQL 16+, Prisma ORM 6.16 |
| **AI Layer** | Google Gemini API (`gemini-2.5-flash`) with zero-dependency deterministic audit narrative fallback |
| **Async & Storage** | BullMQ + Redis 7 (optional), S3-compatible object storage or local disk adapter |
| **Quality & CI** | Jest, Supertest, React Testing Library, Playwright, GitHub Actions CI |

---

## Quick Start

### Option 1: Docker Compose (Full Stack)

```bash
docker compose up --build
```

- **Web App**: `http://localhost:3000` (click **Try Live Demo (One-Click)** or **Create a workspace**)
- **API & Swagger Docs**: `http://localhost:4000/docs`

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
| `REDIS_URL` | API | `redis://localhost:6379` | Optional; leave empty to run without BullMQ reminder queues |
| `JWT_SECRET` | API | — | Required signing secret for short-lived access tokens |
| `JWT_REFRESH_SECRET` | API | — | Required HMAC secret for rotating refresh token hashes |
| `ACCESS_TOKEN_TTL` | API | `15m` | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | API | `14` | Refresh token cookie & DB validity in days |
| `FRONTEND_ORIGIN` | API | `http://localhost:3000` | Comma-separated allowed CORS origins |
| `COOKIE_SECURE` | API | `false` | Set `true` in HTTPS production deployments |
| `COOKIE_SAME_SITE` | API | `lax` | Set `none` when frontend and API run on separate HTTPS origins |
| `COOKIE_DOMAIN` | API | *(empty)* | Optional cookie domain override |
| `ALLOW_PUBLIC_REGISTRATION` | API | `true` | Allow self-service `/register` workspace creation |
| `STORAGE_DRIVER` | API | `local` | Attachment storage driver (`local` or `s3`) |
| `S3_REGION` / `S3_BUCKET` / `S3_ENDPOINT` | API | `ap-southeast-1` / `procureflow` | S3-compatible bucket settings when `STORAGE_DRIVER=s3` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | API | *(empty)* | S3 credentials when `STORAGE_DRIVER=s3` |
| `GEMINI_API_KEY` | API | *(empty)* | Optional Google Gemini API key for live LLM audit narratives (falls back deterministically when omitted) |
| `GEMINI_MODEL` | API | `gemini-2.5-flash` | Optional Gemini model identifier |
| `NEXT_PUBLIC_API_URL` | Web | `http://localhost:4000` | Public NestJS API base URL consumed by the Next.js frontend |
| `LOG_LEVEL` | API | `info` | Application log verbosity |

---

## Testing & Verification

```bash
node scripts/preflight.mjs                  # Static import graph & API client contract check
npm run lint                                # ESLint across apps/api and apps/web (0 errors)
npm run typecheck                           # TypeScript strict check across workspaces (0 errors)
npm test                                    # Unit & integration suites (3-Way Match, AI fallback, RBAC, UI)
npm run build                               # Production builds for NestJS and Next.js
npm --workspace apps/api run test:e2e       # Supertest + PostgreSQL end-to-end API & RBAC verification
npm --workspace apps/web run test:e2e       # Playwright headless browser E2E verification
npm audit                                   # Dependency vulnerability audit
```

---

## License

Released under the [MIT License](LICENSE).
