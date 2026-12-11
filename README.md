# ProcureFlow

Purchasing and invoice checking for companies, with automatic 3-way matching.

[![CI](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-16-0F172A?logo=next.js)
![NestJS](https://img.shields.io/badge/NestJS-11-0F172A?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-0F172A?logo=postgresql&logoColor=white)

**Links:** [Live Sandbox (1-Click Demo)](https://procureflow-hq.vercel.app) · [Releases](https://github.com/aldxynnn/ProcureFlow/releases)

---

**What:** A purchasing app for companies: purchase request → approval → purchase order → goods receipt → invoice, with automatic 3-way matching.

**Why:** Companies lose money when they pay invoices that don't match what was ordered or received. Checking PO, receipt, and invoice by hand is slow and error-prone.

**Key decisions**
- **Modular monolith, not microservices** — one deployable app with clear modules is simpler for a small team and still easy to split later ([ADR 001](docs/decisions/001-modular-monolith.md)).
- **Shared database with a tenant ID** — simplest way to support many companies; every query is scoped by `organizationId` ([ADR 002](docs/decisions/002-shared-db-tenancy.md)).
- **Rule-based matching first, AI second** — the 3-way match is deterministic code; AI (Gemini API) is only used to read invoice documents (OCR) and assist reviewers, never to approve payments.
- **Background jobs with BullMQ/Redis** — slow work like batch invoice audits doesn't block the user, with an in-process fallback when Redis is unavailable ([ADR 004](docs/decisions/004-async-jobs.md)).

**What I learned**
- Modeling a real business process (roles, approvals, budgets).
- Writing down architecture decisions and their trade-offs (see `docs/decisions/`).
- Where AI is useful and where it shouldn't make decisions.

**How I built this:** AI-assisted development. I owned the domain model, architecture decisions, and testing.

---

## Screenshots

| Spend Overview & Budget Control | 3-Way Match & Anomaly Queue |
| --- | --- |
| ![Overview Dashboard](docs/screenshots/dashboard.png) | ![3-Way Match Audit](docs/screenshots/ai-three-way-match.png) |

| Invoice OCR Extraction | Purchase Orders & Goods Receipt |
| --- | --- |
| ![Invoice OCR](docs/screenshots/ai-ocr-copilot.png) | ![Procurement Workflow](docs/screenshots/procurement-workflow.png) |

<details>
<summary>Demo login screen</summary>

![One-Click Demo Login](docs/screenshots/demo-login.png)

</details>

---

## Core Features

- **Multi-company workspaces:** Every query and background job is scoped to the authenticated user's `organizationId`.
- **5 roles with permissions:** `ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, and `EMPLOYEE` (Requester), enforced by `RolesGuard`.
- **Request & approval workflow:** Department-scoped purchase requests, manager approvals, RFQs, supplier quotations, and segregation-of-duties checks.
- **Department budgets that can't be overspent:** PostgreSQL `SELECT ... FOR UPDATE` locks commit budget funds when POs are issued and move committed spend to verified spend on invoice approval.
- **Purchase orders & goods receipts:** Full lifecycle from PO issuance through partial or full goods receipt capture.
- **Automatic 3-way match:** Deterministic checks across PO, Goods Receipt, and Invoice covering quantity variances, unit price tolerances, tax math, duplicate invoices, split-PO evasion, and supplier compliance.
- **1-click demo login per role:** Open [procureflow-hq.vercel.app](https://procureflow-hq.vercel.app) and switch across all 5 roles in an isolated demo tenant without signing up.

---

## Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js 16 (apps/web)"]
    UI["Procurement UI & 3-Way Match Matrix"]
    DemoBar["1-Click Demo & Role Switcher"]
    OcrModal["Invoice PDF/Image Upload"]
  end

  subgraph API["NestJS 11 Modular Monolith (apps/api)"]
    Guards["JWT + Rotating Refresh Tokens · RolesGuard · RateLimit"]
    S2P["PR → RFQ → PO → GRN → Invoice"]
    Engine["Deterministic 3-Way Match Engine"]
    Queue["Batch Audit Queue (BullMQ / In-Process Fallback)"]
    AI["Gemini API OCR (with Deterministic Fallback)"]
  end

  subgraph Data["Persistence"]
    PG[("PostgreSQL 16 + Prisma")]
    Redis[("Redis 7 (Optional)")]
    Storage[("S3 / Local Storage")]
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
  S2P --> PG
  Engine --> PG
  S2P --> Storage
```

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query
- **Backend:** NestJS 11, TypeScript, Prisma ORM, PostgreSQL 16, JWT + HttpOnly refresh tokens, Zod, Swagger (`/docs`)
- **Async & AI:** BullMQ + Redis (optional), Google Gemini API (optional, with deterministic fallback)
- **Testing & CI:** Jest, Supertest, React Testing Library, Playwright, GitHub Actions

---

## Getting Started

### Docker Compose

```bash
docker compose up --build
```

- **Web App:** `http://localhost:3000`
- **API & Swagger Docs:** `http://localhost:4000/docs`
- **Readiness Probe:** `http://localhost:4000/health/ready`

### Local Development

Prerequisites: Node.js 22+, PostgreSQL 16+ (Redis 7 optional).

```bash
npm install
cp .env.example .env
node scripts/generate-secrets.mjs
npm run db:generate
npm run db:deploy

npm --workspace apps/api run start:dev
npm --workspace apps/web run dev
```

See [`.env.example`](.env.example) for all environment variables.

---

## Testing

```bash
node scripts/preflight.mjs
npm run lint
npm run typecheck
npm test
npm run build
npm --workspace apps/api run test:e2e
npm --workspace apps/web run test:e2e
```

---

## Extras / Experimental

- **AI Audit Copilot:** Chat drawer grounded in the selected invoice's PO, GRN, and mismatch findings to help reviewers draft dispute notes.
- **Multi-model Gemini fallback chain:** Automatically falls back across Gemini models and to a local deterministic parser on rate limits or timeouts.
- **Observability hooks:** `x-request-id` correlation headers, structured JSON logs, `/health/ready`, and optional Sentry integration.
- **AWS deployment guide:** Reference deployment notes in [docs/deployment/aws.md](docs/deployment/aws.md).

---

## Docs

- [docs/architecture.md](docs/architecture.md) — Module architecture and request flow.
- [docs/decisions/](docs/decisions/) — Architecture Decision Records (ADRs 001–007).
- [docs/database.md](docs/database.md) · [docs/api.md](docs/api.md) · [docs/permission-matrix.md](docs/permission-matrix.md) · [docs/security.md](docs/security.md)

## License

MIT — see [LICENSE](LICENSE).
