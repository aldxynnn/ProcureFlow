# ProcureFlow

Multi-tenant procurement (Source-to-Pay), spend governance, and automated 3-way invoice matching platform.

[![CI](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-16-0F172A?logo=next.js)
![NestJS](https://img.shields.io/badge/NestJS-11-0F172A?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-0F172A?logo=postgresql&logoColor=white)

**Live Sandbox (1-Click 5-Role Demo):** [procureflow-hq.vercel.app](https://procureflow-hq.vercel.app) · **Releases:** [GitHub Releases](https://github.com/aldxynnn/ProcureFlow/releases)

---

## Overview & Key Architectural Decisions

Companies lose money when vendor invoices are paid without verifying that quantities, unit prices, and taxes match the approved Purchase Order and actual Goods Receipt. Reconciling these documents manually across departments is slow and error-prone.

ProcureFlow models the purchasing lifecycle (**Purchase Request → Approval → RFQ → Purchase Order → Goods Receipt → Invoice**) with automated 3-way matching and strict tenant isolation:

- **Modular monolith over microservices ([ADR 001](docs/decisions/001-modular-monolith.md)):** Keeps deployment, transactional consistency, and local testing simple while maintaining clean domain boundaries inside NestJS.
- **Shared database with tenant scoping ([ADR 002](docs/decisions/002-shared-db-tenancy.md)):** Every database query and async job lookup is scoped by `organizationId` from verified JWT claims; cross-tenant probes return `404`.
- **Deterministic matching first, AI second:** The 3-way match engine and anomaly rules are deterministic code. Google Gemini API is used only for optional PDF/image invoice OCR and review assistance — never to auto-approve payments.
- **Background jobs with graceful fallback ([ADR 004](docs/decisions/004-async-jobs.md)):** Batch invoice audits run through BullMQ + Redis, with an in-process async fallback preserving the same API contract when Redis is not configured.
- **Rotating refresh tokens & row-locked budgets ([ADR 007](docs/decisions/007-auth-refresh.md)):** Short-lived JWT access tokens (`15m`) paired with `HttpOnly` HMAC-SHA256 hashed refresh tokens, and PostgreSQL `SELECT ... FOR UPDATE` locks to prevent department budget overspending.

---

## Product Screenshots

| Spend Overview & Budget Control | 3-Way Match & Anomaly Queue |
| --- | --- |
| ![Overview Dashboard](docs/screenshots/dashboard.png) | ![3-Way Match Audit](docs/screenshots/ai-three-way-match.png) |

| Invoice OCR Extraction | Purchase Orders & Goods Receipt |
| --- | --- |
| ![Invoice OCR](docs/screenshots/ai-ocr-copilot.png) | ![Procurement Workflow](docs/screenshots/procurement-workflow.png) |

<details>
<summary>One-click demo login screen</summary>

![One-Click Demo Login](docs/screenshots/demo-login.png)

</details>

---

## Core Capabilities

- **Deterministic 7-category 3-way match (`PO ↔ GRN ↔ Invoice`):** Checks quantity variances (overbilling vs. received/ordered), unit price tolerances (`> 2%` warning, `> 5%` critical), tax and arithmetic integrity, duplicate invoice detection, split-PO threshold evasion, supplier compliance, and segregation-of-duties violations — producing a `0–100` risk score, recommended action, CSV export, and printable audit reports.
- **Transactional Source-to-Pay workflow:** Department-scoped purchase requests, manager approvals, competitive RFQs and vendor quotes, PO issuance, partial/full goods receipts, and row-locked budget tracking (`Committed` → `Verified`).
- **Multi-tenant RBAC & 1-click demo sandbox:** Enforces `ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, and `EMPLOYEE` permissions via `RolesGuard`. Evaluators can switch across all 5 roles live at [procureflow-hq.vercel.app](https://procureflow-hq.vercel.app) inside an isolated demo tenant (`isDemo = true`).
- **Security hardening:** Strict `ValidationPipe`, magic-byte + MIME upload validation, sliding-window per-IP rate limiting, and security headers (CSP, HSTS, `X-Frame-Options: DENY`).

---

## System Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js 16 App Router (apps/web)"]
    UI["Procurement UI & 3-Way Match Matrix"]
    DemoBar["1-Click Demo & Role Switcher"]
    OcrModal["Invoice PDF/Image Upload"]
  end

  subgraph API["NestJS 11 Modular Monolith (apps/api)"]
    Guards["JWT + Rotating Refresh Tokens · RolesGuard · RateLimit · Helmet"]
    S2P["PR → RFQ → Quote → PO → GRN → Invoice"]
    Engine["Deterministic 7-Category 3-Way Match Engine"]
    Queue["Batch Audit Queue (BullMQ / In-Process Fallback)"]
    AI["Gemini API OCR (with Deterministic Fallback)"]
  end

  subgraph Data["Persistence & Storage"]
    PG[("PostgreSQL 16 + Prisma ORM")]
    Redis[("Redis 7 / BullMQ (Optional)")]
    Storage[("S3-Compatible / Local Storage")]
  end

  UI --> Guards
  DemoBar --> Guards
  OcrModal --> Guards
  Guards --> S2P
  Guards --> Engine
  Guards --> Queue
  Engine --> AI
  Queue --> Engine
  Queue -.-> Redis
  S2P -->|"Row-Locked Transactions"| PG
  Engine --> PG
  S2P --> Storage
```

---

## Repository Structure

```text
ProcureFlow/
├── .github/workflows/ci.yml      # Lint, typecheck, unit, API E2E, Playwright E2E & build
├── apps/
│   ├── api/                      # NestJS 11 modular monolith, Prisma schema/migrations & E2E tests
│   └── web/                      # Next.js 16 App Router frontend & Playwright E2E suite
├── docs/
│   ├── decisions/                # Architecture Decision Records (ADR 001–007)
│   ├── workflows/                # Domain workflow specs (PR, RFQ, GRN, Invoice Verification)
│   ├── deployment/               # AWS deployment reference
│   ├── architecture.md           # Module architecture & data flow
│   ├── database.md               # Schema & indexing design
│   ├── api.md                    # REST API documentation
│   ├── permission-matrix.md      # 5-role RBAC matrix
│   └── security.md               # Threat model & security controls
├── scripts/                      # preflight.mjs, generate-secrets.mjs
├── docker-compose.yml            # Full-stack local development (Postgres, Redis, API, Web)
└── .env.example                  # Complete environment variable reference
```

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query v5
- **Backend:** NestJS 11, TypeScript, Prisma ORM, PostgreSQL 16, JWT / Cookie Auth, `class-validator`, Zod v4, Helmet, Swagger (`/docs`)
- **Async, Storage & AI:** BullMQ + Redis 7 (optional), S3-compatible / local storage, Google Gemini API (optional, with deterministic fallback)
- **Testing & CI:** Jest, Supertest, React Testing Library, Playwright, GitHub Actions

---

## Quick Start

### Option 1: Docker Compose

```bash
docker compose up --build
```

- **Web App:** `http://localhost:3000`
- **API & Swagger Docs:** `http://localhost:4000/docs`
- **Readiness Probe:** `http://localhost:4000/health/ready`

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

See [`.env.example`](.env.example) for all environment variables (including optional `REDIS_URL`, `STORAGE_DRIVER`, `GEMINI_API_KEY`, and `SENTRY_DSN`).

---

## Testing & Verification

```bash
node scripts/preflight.mjs                  # Import graph & API contract check
npm run lint                                # ESLint across workspaces
npm run typecheck                           # Strict TypeScript check
npm test                                    # Unit test suites
npm run build                               # Production builds (API + Web)
npm --workspace apps/api run test:e2e       # Supertest + PostgreSQL API E2E tests
npm --workspace apps/web run test:e2e       # Playwright browser E2E suite
```

---

## Additional / Experimental Features

- **AI Audit Copilot:** Tenant-scoped chat drawer grounded in the selected invoice's PO, GRN, and mismatch findings to help reviewers draft dispute notes.
- **Multi-model Gemini fallback chain:** Automatically falls back across Gemini models and to a local deterministic parser on rate limits or timeouts.
- **Observability hooks:** End-to-end `x-request-id` correlation headers, structured JSON request logs, `/health/ready`, and optional Sentry integration.
- **AWS deployment guide:** Reference infrastructure notes in [docs/deployment/aws.md](docs/deployment/aws.md).

## License

MIT — see [LICENSE](LICENSE).
