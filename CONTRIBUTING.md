# Contributing to ProcureFlow

Thank you for contributing to ProcureFlow.

## Development Setup

1. Ensure **Node.js 22+** and **PostgreSQL 16** (or Docker Desktop) are installed.
2. Install workspace dependencies:

   ```bash
   npm ci
   ```

3. Copy `.env.example` to `apps/api/.env` and configure `DATABASE_URL`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`.
4. Generate the Prisma client and apply migrations:

   ```bash
   npm run db:generate
   npm run db:deploy
   ```

## Quality Checks

Before opening a pull request, please ensure all checks pass from the repository root:

```bash
node scripts/preflight.mjs
npm run lint
npm run typecheck
npm test
npm run build
```

If your changes modify Prisma schema or API endpoints, also run the API E2E suite against PostgreSQL:

```bash
npm --workspace apps/api run test:e2e
```

## Pull Request Guidelines

- Keep changes focused and scoped to a clear feature or bug fix.
- Preserve tenant isolation (`organizationId`) and role-based access boundaries on all new or updated endpoints.
- Add or update unit/integration tests for behavioral changes.
- Avoid committing secrets, `.env` files, or local build artifacts.
