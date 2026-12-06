<div align="left">
  <img src="apps/web/public/procureflow-logo.svg" alt="ProcureFlow" width="44" />
  <h1>ProcureFlow</h1>
  <p>Multi-tenant Procurement & Spend Management Platform built with Next.js, NestJS, Prisma, PostgreSQL, and Redis.</p>
</div>

[![Live Demo](https://img.shields.io/badge/Live%20Demo-procure--flow--ivory.vercel.app-0d9488?logo=vercel&logoColor=white)](https://procure-flow-ivory.vercel.app)
[![ProcureFlow CI](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0d4f67.svg)](LICENSE)

> **Live Demo:** [procure-flow-ivory.vercel.app](https://procure-flow-ivory.vercel.app) — Register an isolated organization workspace with optional starter data in seconds.

---

## Overview

ProcureFlow centralizes internal purchasing from initial demand through invoice verification in a single auditable, multi-tenant workspace:

```text
Purchase Request → Manager Approval → RFQ & Vendor Invitations → Quotations & Selection → Purchase Order → Goods Receipt → Invoice Three-Way Match
```

Every organization operates inside its own isolated tenant boundary with role-based access control (`EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, `ADMIN`), transactional budget commitment, partial/full goods receipt tracking, and an immutable audit trail.

---

## Product Screenshots

| Workspace Overview | Purchase Requests & Approvals |
| --- | --- |
| ![Organization Workspace Overview](docs/screenshots/web-dashboard.png)<br />*Role-scoped workspace overview with tenant KPIs and spend control snapshot.* | ![Purchase Requests Register](docs/screenshots/web-requests.png)<br />*Purchase request register tracking demand from submission through manager approval.* |

| Supplier Directory | Budgets & Spend Control |
| --- | --- |
| ![Vendors Supplier Directory](docs/screenshots/web-vendors.png)<br />*Tenant-scoped vendor master directory for RFQs, purchase orders, and invoicing.* | ![Budgets and Spend Control](docs/screenshots/web-budgets.png)<br />*Operating budgets tracking allocated, committed, and verified procurement spend.* |

---

## Key Features

- **Self-Service Multi-Tenant Workspaces** — Any team or evaluator can register an isolated organization workspace at `/register` with optional starter role accounts and sample data, or run in invite-only mode (`ALLOW_PUBLIC_REGISTRATION=false`).
- **Role-Scoped Operational Workspaces** — Dedicated views and API boundaries for requesters, managers, procurement specialists, finance controllers, and tenant administrators.
- **Sourcing & Quotation Comparison** — Convert approved purchase requests into RFQs, invite approved suppliers, capture line-item quotes, and award the winning quotation.
- **Budget & Purchase Order Controls** — Row-locked (`FOR UPDATE`) budget commitment on PO issuance and commitment release upon invoice approval.
- **Goods Receipt & Three-Way Matching** — Track partial and full deliveries against PO lines, then automatically verify invoice quantities and unit prices against PO + receipt records.
- **Document Attachments & Audit Ledger** — Local or S3-compatible object storage (tenant-prefixed keys and signed URLs) alongside full change history in PostgreSQL.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, TanStack Query |
| **Backend API** | NestJS 11, TypeScript, Passport/JWT, Swagger (`/docs`) |
| **Database** | PostgreSQL 16, Prisma ORM |
| **Async Jobs** | BullMQ + Redis 7 (optional; gracefully disabled when `REDIS_URL` is omitted) |
| **Storage** | S3-compatible object storage (`@aws-sdk/client-s3`) or local disk adapter |
| **Testing & CI** | Jest, Supertest, Testing Library, Playwright, GitHub Actions |

---

## Architecture & Documentation

```text
Next.js / React / TypeScript (apps/web)
          │
          │ REST / JSON + HttpOnly Refresh Cookie
          ▼
NestJS Modular Monolith (apps/api)
  ├─ Auth, Setup & Multi-Tenant Onboarding
  ├─ Purchase Requests & Approvals
  ├─ Vendors, RFQs & Quotations
  ├─ Purchase Orders & Goods Receipts
  ├─ Invoices & Three-Way Matching
  ├─ Budgets, Audit Trail & Attachments
  └─ Background Reminder Worker
          │
     ┌────┴─────┐
     ▼          ▼
PostgreSQL   Redis / BullMQ (optional)
     │
     └──────────────► S3 / Local Storage
```

Detailed engineering documentation lives in [`docs/`](docs/):

- [Product Requirements](docs/product-requirements.md)
- [Architecture Overview](docs/architecture.md)
- [Database Design](docs/database.md)
- [API Conventions](docs/api.md)
- [Permission Matrix](docs/permission-matrix.md)
- [Security Model](docs/security.md)
- [Workflow Specs](docs/workflows/purchase-request.md) ([RFQ](docs/workflows/rfq.md), [Goods Receipt](docs/workflows/goods-receipt.md), [Invoice Verification](docs/workflows/invoice-verification.md))
- [Architecture Decision Records](docs/decisions/001-modular-monolith.md)
- [AWS Deployment Baseline](docs/deployment/aws.md)

---

## Quick Start

### Option 1: Docker Compose (Recommended)

1. Start PostgreSQL, Redis, the NestJS API, and the Next.js frontend:

   ```bash
   docker compose up --build
   ```

2. Open `http://localhost:3000`.
3. Click **Create a workspace** (or visit `http://localhost:3000/register`) to launch a new isolated organization.
4. Swagger API documentation is available at `http://localhost:4000/docs`.

To reset your local containers and database volume:

```bash
docker compose down -v
docker compose up --build
```

### Option 2: Local Node.js Development

Prerequisites: **Node.js 22+**, **PostgreSQL 16**, and optionally **Redis 7**.

1. Install dependencies and copy environment templates:

   ```bash
   npm install
   cp .env.example .env
   ```

2. Generate strong JWT secrets if needed:

   ```bash
   node scripts/generate-secrets.mjs
   ```

3. Generate Prisma client and apply database migrations:

   ```bash
   npm run db:generate
   npm run db:deploy
   ```

4. Run the API and web app in separate terminals:

   ```bash
   npm --workspace apps/api run start:dev
   npm --workspace apps/web run dev
   ```

---

## Self-Service Multi-Tenant Onboarding

ProcureFlow supports open multi-tenant registration out of the box:

- **Public Workspace Creation (`/register` and `/setup`)**: Anyone visiting a deployed instance can create their own isolated organization, first department, and administrator account via `POST /api/auth/register`.
- **Optional Evaluation Starter Data**: Checking **Load starter workspace data** during workspace creation provisions sample `EMPLOYEE`, `MANAGER`, `PROCUREMENT`, and `FINANCE` accounts (using the chosen password), operating budgets, vendors, and purchase requests strictly scoped to that new tenant.
- **Slugless Sign-In**: Users whose email belongs to a single workspace can sign in with just email and password; users in multiple workspaces can specify their organization slug.
- **Invite-Only Mode**: Set `ALLOW_PUBLIC_REGISTRATION=false` on the API to restrict new organization creation once initial setup is complete.

---

## Environment Variables

| Variable | Scope | Default / Example | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | API | `postgresql://...` | PostgreSQL connection string |
| `REDIS_URL` | API | `redis://localhost:6379` | Optional; if omitted, reminder jobs are skipped |
| `JWT_SECRET` | API | — | Required access token signing secret |
| `JWT_REFRESH_SECRET` | API | — | Required refresh token HMAC secret |
| `FRONTEND_ORIGIN` | API | `http://localhost:3000` | Comma-separated allowed CORS origins |
| `COOKIE_SECURE` | API | `false` | Set `true` in HTTPS production |
| `COOKIE_SAME_SITE` | API | `lax` (or `none` when `COOKIE_SECURE=true`) | Use `none` for cross-origin frontend + API deploys |
| `ALLOW_PUBLIC_REGISTRATION` | API | `true` | Set `false` to disable self-service workspace creation |
| `STORAGE_DRIVER` | API | `local` | `local` or `s3` |
| `NEXT_PUBLIC_API_URL` | Web | `http://localhost:4000` | Public API base URL consumed by the browser |

---

## Testing & Quality Gates

```bash
node scripts/preflight.mjs   # Verify imports, API client methods, and core files
npm run lint                 # ESLint across API and Web
npm run typecheck            # TypeScript checks across both workspaces
npm test                     # Jest unit test suites
npm run build                # Production builds for NestJS and Next.js
```

End-to-end tests (requires running PostgreSQL and Redis):

```bash
npm --workspace apps/api run test:e2e
npm --workspace apps/web run test:e2e
```

---

## Deployment Notes

- **Containerized / Single-Origin**: Use [`docker-compose.prod.yml`](docker-compose.prod.yml) or the included ECS workflow ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) and [AWS baseline](docs/deployment/aws.md)).
- **Split Frontend & Backend (e.g. Vercel + Render/Railway/Fly)**:
  - Set `NEXT_PUBLIC_API_URL` on the web app to your HTTPS API URL.
  - Set `FRONTEND_ORIGIN` on the API to your exact frontend HTTPS URL(s) (comma-separated if multiple).
  - Set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` on the API so `HttpOnly` refresh cookies work across origins (`trust proxy` is enabled automatically).

---

## License

Released under the [MIT License](LICENSE).
