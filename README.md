# ProcureFlow — Multi-Tenant Source-to-Pay & 3-Way Match Platform

**ProcureFlow helps finance and procurement teams manage purchase requests, supplier quotes, budgets, and 3-way invoice verification in one multi-tenant system.**

Employees submit purchase requests that route to managers for approval, convert into RFQs and purchase orders with locked budget commitments, and reconcile against goods receipts and supplier invoices before disbursement.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-procureflow--hq.vercel.app-0F172A?style=flat-square&logo=vercel&logoColor=white)](https://procureflow-hq.vercel.app)
[![ProcureFlow CI](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/aldxynnn/ProcureFlow/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/Release-v2.2.0-0F172A?style=flat-square)](https://github.com/aldxynnn/ProcureFlow/releases/tag/v2.2.0)
[![Tests](https://img.shields.io/badge/Tests-67%20CI%20(64%20Unit%20%2B%203%20API%20E2E)-16A34A?style=flat-square)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat-square)](LICENSE)

**Stack:** Next.js 16 (React 19, TypeScript, TanStack Query) · NestJS 11 (Prisma 6, PostgreSQL 16, Redis 7 + BullMQ) · Optional Gemini AI

---

## Try it in 1 minute

| What | Link | Login |
| :--- | :--- | :--- |
| **Web app** | [procureflow-hq.vercel.app](https://procureflow-hq.vercel.app) | Open the demo or sign in at `/login`. Register a new workspace at `/register`. |
| **API readiness** | [/health/ready](https://api-production-7bb3b.up.railway.app/health/ready) | — |

> [!NOTE]
> The backend and database run on a free tier. The first request after an idle period can take 15–30 seconds. The demo shows a status message and retries automatically.

### Explore this version

1. Choose **How it works** at `/` to follow a purchase from order to delivery. **Review invoice** opens the corresponding Vanguard invoice in the demo. **Explore demo** takes you straight to the dashboard.
2. Open a supplier under **Needs review**. Compare ordered, received and billed quantities, then expand **See calculation**. A confirmed hold updates the invoice and the audit trail.
3. In **3-Way Match Audit**, run **Upload Invoice (AI OCR)** with the sample PDF. Try **Audit Copilot** to prepare a vendor dispute.
4. Open **Demo** in the top bar to switch roles or reset the sample data.

---

## Screenshots

![Procurement in sync](docs/screenshots/landing.png)

| Procurement overview | 3-Way Match & Anomaly Audit |
| :---: | :---: |
| ![Procurement overview](docs/screenshots/dashboard.png) | ![3-Way Match Audit Workspace](docs/screenshots/ai-three-way-match.png) |

The demo invoice shows 20 units billed and 12 received. The review compares all three documents and shows the estimated difference before anyone places a hold.

![Invoice review in dark mode](docs/screenshots/invoice-review.png)

| Invoice OCR & Variance Preview | Purchase Orders & Goods Receipts |
| :---: | :---: |
| ![Invoice OCR Upload Modal](docs/screenshots/ai-ocr-copilot.png) | ![Purchase Orders Workbench](docs/screenshots/procurement-workflow.png) |

| Sign-in | Three-step workspace registration |
| :---: | :---: |
| ![Sign-In View](docs/screenshots/demo-login.png) | ![Workspace Registration](docs/screenshots/workspace-register.png) |

Choose **ID** for Bahasa Indonesia or **EN** for English. The browser remembers the language on this device. During [registration on mobile](docs/screenshots/pendaftaran-ponsel.png) and desktop, you can switch languages or go back a step using the form or your browser without losing your entries. Reloading or leaving the form clears the draft.

| Pendaftaran ruang kerja | Ringkasan pengadaan |
| :---: | :---: |
| ![Siapkan akun admin](docs/screenshots/pendaftaran.png) | ![Ringkasan pengadaan](docs/screenshots/dasbor.png) |

---

## Product features

### Source-to-Pay workflow & budget control
- **Purchase requests & approvals:** Department-scoped requests routed to direct-report managers with segregation-of-duties (SoD) checks so requesters cannot approve their own spend.
- **RFQs & competitive quotes:** Convert approved requests into RFQs, invite vendors, record itemized bids, and award a winner atomically while rejecting competing quotes.
- **Row-locked budgets & goods receipts:** Issuing a PO locks the target `Budget` row (`SELECT ... FOR UPDATE`) to verify remaining funds and increment `committedCents`; partial/full GRNs lock the PO row before updating received quantities.
- **Integer money accounting:** Monetary values are stored as `BIGINT` integer cents to avoid floating-point rounding drift; quantities use `DECIMAL(18,4)`.

### Deterministic 3-way match + optional AI
- **7-category match engine:** Reconciles PO ↔ GRN ↔ Invoice across quantity variances, unit price tolerances (`> 2%` warn / `> 5%` critical), tax/subtotal arithmetic, duplicate invoice stems/windows, split-PO threshold evasion, vendor master compliance, and governance/SoD rules.
- **Optional Gemini fallback chain:** When `GEMINI_API_KEY` is set, OCR extraction, audit narratives, and the grounded Copilot cascade `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine` on `429`, timeouts, or Zod schema failures. Prompt-injection attempts are refused deterministically.

### Security & async operations
- **Multi-tenant & RBAC isolation:** Every domain read/write scopes to `organizationId` from verified JWT claims across 5 roles (`ADMIN`, `FINANCE`, `PROCUREMENT`, `MANAGER`, `EMPLOYEE`). Demo role switching and resets are locked to `Organization.isDemo = true`.
- **Auth & API hardening:** Short-lived JWTs (`15m`), atomic refresh-token rotation with reuse detection (`AUTH_REFRESH_REUSE_DETECTED`), sliding-window `RateLimitGuard`, magic-byte upload checks, CSV formula neutralization, and Swagger `/docs` disabled in production by default.
- **BullMQ + in-process fallback:** Multi-invoice batch audits (`POST /api/match-audit/batch-jobs`) run on BullMQ + Redis 7, or fall back seamlessly to an in-process async runner when `REDIS_URL` is unset.

```mermaid
flowchart LR
  Web["Next.js 16 App (apps/web)"] -->|"REST + HttpOnly Refresh Cookie"| API["NestJS 11 Modular Monolith (apps/api)"]
  API -->|"Row-Locked Transactions"| PG[("PostgreSQL 16 + Prisma")]
  API -.->|"BullMQ (or In-Process Fallback)"| Redis[("Redis 7")]
  API -.->|"Optional Structured JSON"| Gemini["Gemini API + Deterministic Engine"]
```

Detailed module layout, architecture trade-offs, and environment variable references live in [docs/architecture.md](docs/architecture.md), [docs/api.md](docs/api.md), [docs/database.md](docs/database.md), and [docs/security.md](docs/security.md).

---

## Engineering decisions

- **Cold starts and idle database drops.** On free-tier hosting, opening the demo right after an idle period initially flashed a raw `503` error, and serverless PostgreSQL occasionally closed idle sockets (`P1017`) mid-batch. I added progressive wake-up retries with a clear status banner on the landing page and transient reconnect retries in `match-audit-db.helper.ts`.
- **Refresh token replay races and budget double-releases.** Non-atomic refresh token lookups allowed concurrent requests to reuse a token before revocation, and unlocked invoice approvals risked double-releasing `committedCents`. Moving rotation into a conditional `updateMany` inside `$transaction` with token-family revocation (`AUTH_REFRESH_REUSE_DETECTED`) and adding `SELECT ... FOR UPDATE` row locks on PO/Invoice/Budget fixed both.
- **Silent analytics field mismatch and weekend demo drift.** Dashboard analytics initially read `inv.number` instead of `inv.invoiceNumber`, and resetting the demo on a Saturday caused baseline POs to trip `WEEKEND_RUSH_EXECUTION`. Fixing the field mapping, pinning demo dates to UTC business days (`businessDayAgo`), and adding unit tests locked the behavior down.

---

## Known limitations

- **In-memory rate limiting:** `RateLimitGuard` tracks sliding windows per API process; multi-replica deployments should front the API with Redis-backed or edge WAF rate limiting.
- **No SSO/OIDC or MFA:** Auth supports workspace-scoped email/password + rotating `HttpOnly` refresh tokens without SAML/OIDC or per-user 2FA.
- **No antivirus upload scanning:** Uploads verify magic bytes, MIME allowlists, path sanitization, and size limits (`5 MB` OCR / `10 MB` attachments), without external malware scanning.
- **Operational spend control, not a general ledger:** Tracks commitments and verified spend rather than double-entry accounting or payment rail settlement.

---

## Tests & CI

GitHub Actions runs the unit and API integration suites on pull requests and pushes to `main` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml) against real PostgreSQL 16 and Redis 7 containers.

| Suite | What is tested | Tests |
| :--- | :--- | :---: |
| API unit (`apps/api`) | 7-category match engine, auth refresh rotation & reuse detection, RBAC & tenant isolation, OCR PDF parser, Copilot guardrails, Gemini fallback & Zod validation, BullMQ/in-process queue, budget/GRN locks | 58 |
| API E2E (`apps/api`) | Health/readiness probes and full Source-to-Pay + OCR + Copilot + Batch Queue + Demo isolation lifecycle against PostgreSQL & Redis | 3 |
| Web unit (`apps/web`) | Status badges, brand SVG rendering, and `503` cold-start demo wake-up recovery | 6 |
| Web E2E (`apps/web`) | Local Playwright checks for language switching, registration, invoice review and the procurement workflow on desktop and mobile | 5 |

---

## Run locally

**Requirements:** Node.js 22+, Docker (or local PostgreSQL 16+ and optional Redis 7).

```bash
# Option 1: Full stack via Docker Compose
docker compose up --build
```

```bash
# Option 2: Local Node.js workspaces
npm ci
cp .env.example apps/api/.env
node scripts/generate-secrets.mjs
# Paste both generated values into apps/api/.env. Set DATABASE_URL and clear REDIS_URL if using the in-process queue.

npm run db:generate
npm run db:deploy

npm --workspace apps/api run start:dev
# In a second terminal at the repository root
npm --workspace apps/web run dev
```

Set any custom public web settings such as `NEXT_PUBLIC_API_URL` in `apps/web/.env.local`.

Open `http://localhost:3000` (API at `http://localhost:4000`, Swagger UI at `http://localhost:4000/docs` in development). All environment variables are listed in [`.env.example`](.env.example) and documented in [docs/architecture.md](docs/architecture.md).

---

Built by [Aldiyanto](https://github.com/aldxynnn) · [MIT License](LICENSE)
