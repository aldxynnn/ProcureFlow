import {
  Controller,
  Get,
  HttpStatus,
  Optional,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { PrismaService } from './common/database/prisma.service';
import { isSentryEnabled } from './common/observability/sentry';
import { JobsService } from './modules/jobs/jobs.service';
import { BatchAuditQueueService } from './modules/match-audit/batch-audit-queue.service';
import { GeminiClientService } from './modules/match-audit/gemini-client.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiClientService,
    @Optional() private readonly jobs?: JobsService,
    @Optional() private readonly batchQueue?: BatchAuditQueueService,
  ) {}

  @Get()
  health() {
    return {
      status: 'ok',
      service: 'procureflow-api',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const dbStart = Date.now();
    let dbStatus: 'connected' | 'unreachable' = 'connected';
    let dbLatencyMs: number | null = null;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - dbStart;
    } catch {
      try {
        await this.prisma.$connect();
        await this.prisma.$queryRaw`SELECT 1`;
        dbLatencyMs = Date.now() - dbStart;
      } catch {
        dbStatus = 'unreachable';
      }
    }

    const redis = this.jobs
      ? await this.jobs.pingRedis()
      : {
          configured: false,
          status: 'not_configured' as const,
          latencyMs: null,
        };

    const aiStatus = this.gemini.getEngineStatus();
    const queueMode =
      this.batchQueue?.getQueueMode() ??
      (redis.status === 'connected' ? 'bullmq-redis' : 'in-process');

    const isReady = dbStatus === 'connected';
    const overallStatus = !isReady
      ? 'unavailable'
      : redis.status === 'degraded'
        ? 'degraded'
        : 'ready';

    res.status(isReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: overallStatus,
      ready: isReady,
      service: 'procureflow-api',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: dbStatus,
          latencyMs: dbLatencyMs,
        },
        redis,
        queue: {
          mode: queueMode,
        },
        ai: {
          mode: aiStatus.mode,
          activeEngine: aiStatus.activeEngine,
          configuredModel: aiStatus.configuredModel,
          defaultModel: aiStatus.defaultModel,
          fallbackChain: aiStatus.fallbackChain,
        },
        observability: {
          sentryEnabled: isSentryEnabled(),
          correlationHeader: 'x-request-id',
        },
      },
    };
  }
}
