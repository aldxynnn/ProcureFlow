# Architecture

## Decision

ProcureFlow uses a **modular monolith**. The codebase is split by business capability but deployed as one API service.

## Modules

- Auth & Users
- Vendors
- Purchase Requests & Approvals
- RFQs & Quotes
- Purchase Orders
- Goods Receipts
- Invoices & Three-Way Matching
- Budgets
- Notifications
- Audit
- Attachments
- Background Jobs
- Dashboard

## Request path

```text
Browser
  -> Next.js UI
  -> REST API
  -> NestJS controller
  -> domain service
  -> Prisma/PostgreSQL
```

Authentication identifies a user and organization. Domain services then enforce role and resource-scope rules. Persistence uses tenant-scoped queries.

## Why modular monolith

ProcureFlow covers tightly coupled procurement domains where local PostgreSQL transactions (approvals, budget commitments, goods receipts, and invoice matching) are essential and independent microservice scaling is unnecessary. Keeping explicit NestJS module boundaries preserves clear domain ownership without distributed operational overhead.

## Async path

```text
HTTP request
  -> transactional state change
  -> enqueue BullMQ job
  -> Redis
  -> worker
  -> notification/audit side effect
```

The queue is used for delayed or non-blocking work such as approval reminders and RFQ deadline reminders.
