# Container & Cloud Deployment Reference

The live showcase deployment runs on **Vercel** (`apps/web`) and **Railway** (`apps/api` + managed PostgreSQL 16 & Redis 7).

Because both `apps/web/Dockerfile` and `apps/api/Dockerfile` build self-contained production images, the same modular monolith topology also maps cleanly onto AWS ECS Fargate (or any OCI container platform):

```text
Internet
  ↓
Application Load Balancer / HTTPS
  ├── Container Service: Next.js Web (apps/web/Dockerfile)
  └── Container Service: NestJS API (apps/api/Dockerfile)
          ├── Managed PostgreSQL 16
          ├── Managed Redis 7 (optional; degrades gracefully to in-process queue)
          └── S3-Compatible Object Storage
```

Runtime secrets (`DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`) must always be injected via platform environment secrets and never committed to source control.
