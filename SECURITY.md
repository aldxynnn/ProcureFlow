# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `2.2.x` | Yes |
| `2.1.x` | Yes |
| `2.0.x` | Yes |
| `< 2.0.0` | No |

## Reporting a Vulnerability

If you discover a security vulnerability in ProcureFlow, please report it responsibly rather than opening a public issue:

1. Use **GitHub Private Vulnerability Reporting** (`Security` → `Advisories` → `Report a vulnerability`) on the [aldxynnn/ProcureFlow](https://github.com/aldxynnn/ProcureFlow/security/advisories) repository.
2. Include reproduction steps, affected endpoint(s) or file(s), impact assessment, and any suggested remediation.
3. We aim to acknowledge reports within **48 hours** and provide a remediation plan or patch promptly for confirmed issues.

## Security Architecture Highlights

- **Authentication & Sessions**: Short-lived signed JWT access tokens (`15m`) paired with rotating, revocable `HttpOnly` HMAC-SHA256 hashed refresh tokens stored in PostgreSQL.
- **Multi-Tenant Isolation & RBAC**: Strict `organizationId` scoping from verified JWT claims across all database queries and async batch audit jobs; role enforcement via `RolesGuard` (`EMPLOYEE`, `MANAGER`, `PROCUREMENT`, `FINANCE`, `ADMIN`).
- **Demo Sandbox Boundary**: Role switching and demo resets verify `Organization.isDemo === true` under row locks (`FOR UPDATE`) and reject real customer tenants (`403 Forbidden`).
- **Input & Upload Defense**: Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), strict magic-byte signature verification (`%PDF-`, PNG, JPEG) + MIME allowlist + size caps (`5 MB` OCR / `10 MB` attachments) + path-traversal boundary checks.
- **AI Safety**: `GEMINI_API_KEY` is passed strictly via the `x-goog-api-key` header (never URLs or logs), with Zod output validation and prompt-injection guardrails on OCR and Audit Copilot endpoints.
- **Transport, Headers & Rate Limiting**: Helmet + Next.js CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, strict CORS origin allowlist, and sliding-window per-IP rate limiting (`429` + `Retry-After`).

For full threat assumptions and known limitations, see [docs/security.md](docs/security.md).
