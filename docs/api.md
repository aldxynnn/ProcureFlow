# API Conventions

Base path: `/api`

## Authentication

Access tokens are JWT bearer tokens. Refresh tokens are opaque, rotated tokens stored as HMAC hashes in PostgreSQL and delivered through an HttpOnly cookie.

## Resource naming

Resources use plural nouns:

- `/api/purchase-requests`
- `/api/rfqs`
- `/api/purchase-orders`
- `/api/goods-receipts/:poId`
- `/api/invoices`
- `/api/vendors`
- `/api/budgets`

## Errors

The API returns JSON with at least:

```json
{
  "statusCode": 400,
  "message": "...",
  "path": "/api/...",
  "timestamp": "..."
}
```

## Validation

Nest `ValidationPipe` is configured with whitelist/transform/forbidNonWhitelisted.

## Pagination and list bounds

List endpoints use bounded queries (maximum 100 records in current list services) to prevent unbounded reads while keeping query behavior predictable. Cursor or page-based pagination can be added as dataset sizes grow.

## Versioning

A version prefix is omitted in the initial release because the API serves the ProcureFlow web application directly without a public compatibility contract. Routes can be moved behind `/api/v1` later without altering the underlying domain model.

## OpenAPI

Swagger UI is available at `/docs` in local development (`NODE_ENV !== 'production'`). In production it is disabled by default and requires `OPENAPI_ENABLED=true` to enable.
