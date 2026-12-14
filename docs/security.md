# Security Model & Threat Assumptions

## Implemented Controls (v2.1.0)

- **Password & Credential Storage**: Salted `bcryptjs` password hashing; secrets supplied exclusively through environment variables (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`, S3 keys).
- **Authentication & Token Lifecycle**: Short-lived signed JWT access tokens (`15m`) paired with atomically rotated, revocable opaque refresh tokens stored as HMAC-SHA256 hashes in PostgreSQL and delivered via `HttpOnly` cookies. Replaying a revoked refresh token triggers reuse detection, revokes all active refresh tokens for that user, and logs `AUTH_REFRESH_REUSE_DETECTED`.
- **Multi-Tenant Isolation & RBAC**: Every domain query and async batch audit job lookup is strictly scoped to `organizationId` extracted from verified JWT claims; `JwtGuard` and `RolesGuard` enforce role boundaries across `EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, and `ADMIN`.
- **Demo Sandbox Isolation**: `POST /api/demo/switch-role` and `POST /api/demo/reset` verify `Organization.isDemo === true` under PostgreSQL `FOR UPDATE` row locks, rejecting non-demo tenants with `403 Forbidden`.
- **Swagger / OpenAPI Gating**: Swagger UI (`/docs`) is disabled in `NODE_ENV=production` unless explicitly enabled via `OPENAPI_ENABLED=true`.
- **Input Validation & Payload Limits**: Global NestJS `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), explicit DTO length/array/numeric bounds, `512kb` JSON/URL-encoded body caps, CSV formula injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`), and parameterized Prisma queries.
- **File Upload & Storage Defense**: Strict magic-byte signature verification (`%PDF-`, PNG, JPEG) + MIME allowlist + size caps (`5 MB` OCR, `10 MB` attachments) + filename sanitization + resolved path-traversal checks; tenant-prefixed S3 object keys with short-lived signed URLs.
- **AI & Prompt-Injection Guardrails**: `GEMINI_API_KEY` is sent solely via the `x-goog-api-key` header (never query parameters or logs); strict Zod response schema validation, control-character sanitization, and prompt-injection detection on OCR and Audit Copilot endpoints.
- **HTTP Security Headers & CORS**: Strict origin allowlist (`FRONTEND_ORIGIN` / `FRONTEND_URL`), Helmet + Next.js `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and disabled `X-Powered-By`.
- **Rate Limiting & Telemetry Hygiene**: Bounded sliding-window per-IP `RateLimitGuard` (`MAX_STORE_ENTRIES = 10,000`, `429 Too Many Requests` + `Retry-After`) covering auth, setup, demo, attachments, OCR, Copilot, single audit, and batch audit job endpoints, plus per-organization active batch queue limits (`MAX_ACTIVE_JOBS_PER_ORG = 5`), CRLF-sanitized `x-request-id` correlation headers, and immutable `AuditLog` entries.

## Threat Assumptions

ProcureFlow assumes a trusted infrastructure/operator boundary (managed PostgreSQL, Redis, and reverse proxy/TLS termination) and is designed as a self-contained enterprise procurement control platform rather than an external identity provider.

## Known Limitations & Production Scale-Out Recommendations

- No native enterprise SSO/OIDC/SCIM or per-user MFA in the current release.
- In-memory sliding-window `RateLimitGuard` is per-process; horizontally scaled multi-replica deployments should front the API with a Redis-backed or edge WAF rate limiter.
- No external antivirus/malware scanning pipeline for uploaded attachments.
- No formal third-party penetration test or SOC 2 / ISO 27001 certification.
- Authorization boundaries must continue to be covered by automated unit and E2E regression tests as new modules are added.
