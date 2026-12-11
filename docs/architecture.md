# Architecture

## Decision

ProcureFlow uses a **modular monolith** architecture (`apps/api` NestJS 11 + `apps/web` Next.js 16 App Router). The backend is organized into clear business-capability modules deployed as a single cohesive API service with transactional PostgreSQL guarantees.

## Backend Modules (`apps/api`)

- **Auth, Setup & Users** — JWT access tokens, rotating `HttpOnly` refresh cookies, tenant bootstrapping, and role management.
- **Organizations & Demo Sandbox** — Multi-tenant workspace isolation, one-click demo seeding, live RBAC role switching, and row-locked demo resets (`isDemo = true`).
- **Vendors & Budgets** — Supplier master compliance (tax IDs, bank verification) and row-locked budget allocation, commitment, and verified spend tracking.
- **Purchase Requests & Approvals** — Department-scoped demand creation, manager approval routing, and segregation of duties (SoD).
- **RFQs & Quotes** — Competitive supplier invitations, line-item quote comparison, and award selection.
- **Purchase Orders & Goods Receipts** — PO approval/issuance, budget commitment locks, and partial/full warehouse GRN verification.
- **Invoices & AI 3-Way Match Audit** — Deterministic 7-category 3-way match engine, Gemini 4 multi-model fallback chain (`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `deterministic-engine`), multimodal PDF/image invoice OCR, grounded AI Audit Copilot, and async batch audit queue.
- **Attachments, Notifications & Audit Trail** — Local/S3 object storage with magic-byte validation, workflow alerts, and append-only audit logs.
- **Health & Observability** — `/health` liveness, `/health/ready` dependency readiness (PostgreSQL reconnect-resilient probe, Redis, queue mode, AI engine), Admin `/api/audit/system-health`, `x-request-id` correlation headers, structured JSON logs, and optional Sentry hooks.

## Request Path

```text
Browser
  -> Next.js 16 App Router UI (apps/web)
  -> REST API + x-request-id + HttpOnly Cookie
  -> Helmet / CORS / RequestIdMiddleware / ValidationPipe
  -> JwtGuard -> RolesGuard -> RateLimitGuard
  -> NestJS Module Controller & Domain Service
  -> Prisma ORM / PostgreSQL 16 (Row-Locked Transactions)
```

Authentication verifies user identity and `organizationId` from signed JWT claims. Domain services enforce role boundaries and tenant-scoped persistence.

## Why Modular Monolith

Source-to-Pay workflows (PR approvals, budget commitments, PO issuance, GRN capture, and 3-way invoice reconciliation) require strong ACID transactions across closely coupled tables. Keeping explicit NestJS module boundaries preserves clear domain ownership without distributed transaction complexity.

## Async Queue & Graceful Fallback Path

```text
HTTP request (POST /api/match-audit/batch-jobs or workflow reminder)
  -> transactional state change / enqueue
  -> BullMQ Queue -> Redis 7 -> BullMQ Worker -> progress & audit updates
  -> (If REDIS_URL is unset or unreachable: graceful in-process async fallback preserving the exact API contract)
```
