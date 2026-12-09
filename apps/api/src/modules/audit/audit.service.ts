import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { isSentryEnabled } from '../../common/observability/sentry';
import { JobsService } from '../jobs/jobs.service';
import { GeminiClientService } from '../match-audit/gemini-client.service';

function jsonSafe(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === 'object' &&
    value &&
    'toJSON' in value &&
    typeof (value as { toJSON?: unknown }).toJSON === 'function'
  ) {
    return jsonSafe((value as { toJSON(): unknown }).toJSON());
  }
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, child]) => [
        key,
        jsonSafe(child),
      ]),
    );
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly gemini?: GeminiClientService,
    @Optional() private readonly jobs?: JobsService,
  ) {}

  async record(input: {
    organizationId: string;
    actorId?: string;
    action: string;
    entityType: string;
    entityId: string;
    oldValue?: unknown;
    newValue?: unknown;
    metadata?: unknown;
  }) {
    return this.prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValueJson: jsonSafe(input.oldValue) as any,
        newValueJson: jsonSafe(input.newValue) as any,
        metadataJson: jsonSafe(input.metadata) as any,
      },
    });
  }

  list(organizationId: string, entityType?: string, entityId?: string) {
    return this.prisma.auditLog.findMany({
      where: {
        organizationId,
        ...(entityType ? { entityType } : {}),
        ...(entityId ? { entityId } : {}),
      },
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async systemHealth(user: AuthUser) {
    if (user.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'System health telemetry is restricted to Administrators',
      );
    }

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

    const [redis, activeUsers, invoiceCount, persistedAudits, auditEvents, recentOcrCount, recentCopilotCount] =
      await Promise.all([
        this.jobs
          ? this.jobs.pingRedis()
          : Promise.resolve({
              configured: false,
              status: 'not_configured' as const,
              latencyMs: null,
            }),
        this.prisma.user.count({
          where: { organizationId: user.organizationId, isActive: true },
        }),
        this.prisma.invoice.count({
          where: { organizationId: user.organizationId },
        }),
        this.prisma.invoiceMatchAudit.count({
          where: { organizationId: user.organizationId },
        }),
        this.prisma.auditLog.count({
          where: { organizationId: user.organizationId },
        }),
        this.prisma.auditLog.count({
          where: {
            organizationId: user.organizationId,
            action: 'EXTRACT_INVOICE_OCR',
          },
        }),
        this.prisma.auditLog.count({
          where: {
            organizationId: user.organizationId,
            action: 'ASK_AUDIT_COPILOT',
          },
        }),
      ]);

    const aiEngine = this.gemini?.getEngineStatus() ?? {
      mode: 'deterministic',
      apiKeyConfigured: false,
      defaultModel: 'gemini-4-hydrogen',
      configuredModel: 'gemini-4-hydrogen',
      fallbackChain: [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'deterministic-engine',
      ],
      activeEngine: 'deterministic-engine',
      lastError: null,
    };

    const mem = process.memoryUsage();
    return {
      status:
        dbStatus !== 'connected'
          ? 'unavailable'
          : redis.status === 'degraded'
            ? 'degraded'
            : 'healthy',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      runtime: {
        nodeVersion: process.version,
        environment: process.env.NODE_ENV ?? 'development',
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      },
      dependencies: {
        database: { status: dbStatus, latencyMs: dbLatencyMs },
        redis,
        queueMode:
          redis.status === 'connected' ? 'bullmq-redis' : 'in-process',
      },
      aiEngine: {
        mode: aiEngine.mode,
        activeEngine: aiEngine.activeEngine,
        configuredModel: aiEngine.configuredModel,
        defaultModel: aiEngine.defaultModel,
        fallbackChain: aiEngine.fallbackChain,
      },
      observability: {
        sentryEnabled: isSentryEnabled(),
        correlationHeader: 'x-request-id',
        structuredJsonLogs: true,
      },
      tenantMetrics: {
        organizationId: user.organizationId,
        activeUsers,
        invoiceCount,
        persistedAudits,
        auditEvents,
        ocrExtractions: recentOcrCount,
        copilotQueries: recentCopilotCount,
      },
    };
  }
}
