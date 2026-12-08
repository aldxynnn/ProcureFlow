import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { RequestIdMiddleware } from '../src/common/utils/request-id';

describe('ProcureFlow API', () => {
  let app: INestApplication;
  beforeAll(async () => {
    process.env.JWT_SECRET ??= 'test-secret';
    process.env.JWT_REFRESH_SECRET ??= 'test-refresh';
    process.env.REDIS_URL ??= '';
    process.env.DATABASE_URL ??=
      'postgresql://procureflow:procureflow@localhost:5432/procureflow?schema=public';
    process.env.FRONTEND_ORIGIN ??= 'http://localhost:3000';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(new RequestIdMiddleware().use);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('exposes /health with version and x-request-id correlation header', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'e2e-health-check-01')
      .expect(200)
      .expect('x-request-id', 'e2e-health-check-01')
      .expect(({ body }) => {
        expect(body.status).toBe('ok');
        expect(body.version).toBe('2.0.0');
      });
  });

  it('exposes /health/ready with DB, Redis, queue mode, and Gemini 4 engine chain', async () => {
    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect(({ body }) => {
        expect(body.ready).toBe(true);
        expect(body.checks.database.status).toBe('connected');
        expect(body.checks.ai.defaultModel).toBe('gemini-4-hydrogen');
        expect(body.checks.ai.fallbackChain).toContain('gemini-3.8-flash');
        expect(body.checks.ai.fallbackChain).toContain('gemini-3.5-flash-lite');
        expect(body.checks.ai.fallbackChain).toContain('deterministic-engine');
      });
  });
});
