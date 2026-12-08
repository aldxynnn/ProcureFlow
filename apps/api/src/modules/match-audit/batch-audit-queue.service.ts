import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { ConnectionOptions, Job, Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { AuthUser } from '../../common/auth/types';
import { MatchAuditService } from './match-audit.service';
import { MatchEngineConfig } from './match-engine';

const QUEUE_RUN_ROLES: readonly Role[] = [
  Role.FINANCE,
  Role.PROCUREMENT,
  Role.ADMIN,
];

const QUEUE_VIEW_ROLES: readonly Role[] = [
  Role.FINANCE,
  Role.PROCUREMENT,
  Role.ADMIN,
  Role.MANAGER,
];

export type BatchAuditJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed';

export interface BatchAuditJobSummary {
  auditedInvoiceCount: number;
  matchedCount: number;
  flaggedAnomalyCount: number;
  preventedOverbillingCents: number;
}

export interface BatchAuditJobState {
  jobId: string;
  organizationId: string;
  status: BatchAuditJobStatus;
  mode: 'bullmq-redis' | 'in-process';
  progress: number;
  processedCount: number;
  totalCount: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  summary: BatchAuditJobSummary | null;
}

export type PublicBatchAuditJob = Omit<BatchAuditJobState, 'organizationId'>;

interface BullBatchJobData {
  organizationId: string;
  user: AuthUser;
  config?: MatchEngineConfig;
}

const MAX_RETAINED_JOBS = 200;
const JOB_TTL_MS = 30 * 60_000;

@Injectable()
export class BatchAuditQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BatchAuditQueueService.name);
  private readonly localJobs = new Map<string, BatchAuditJobState>();
  private queue?: Queue<BullBatchJobData>;
  private worker?: Worker<BullBatchJobData>;
  private connection?: IORedis;
  private redisReady = false;
  private warnedOffline = false;

  constructor(
    private readonly config: ConfigService,
    private readonly matchAudit: MatchAuditService,
  ) {}

  onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim();
    if (!redisUrl) {
      this.logger.log(
        'REDIS_URL unset; batch audit queue operating in graceful in-process async mode.',
      );
      return;
    }

    try {
      this.connection = new IORedis(redisUrl, {
        maxRetriesPerRequest: null,
        connectTimeout: 2500,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times) => {
          if (times > 5) return Math.min(times * 5000, 30_000);
          return Math.min(times * 500, 2500);
        },
      });

      this.connection.on('ready', () => {
        this.redisReady = true;
        this.warnedOffline = false;
        this.logger.log('BullMQ batch audit queue connected to Redis.');
      });

      this.connection.on('close', () => {
        this.redisReady = false;
      });

      this.connection.on('error', (err) => {
        this.redisReady = false;
        if (!this.warnedOffline) {
          this.warnedOffline = true;
          this.logger.warn(
            `Redis unavailable for batch audit queue (${err.message}); falling back to in-process async runner.`,
          );
        }
      });

      const conn = this.connection as unknown as ConnectionOptions;
      this.queue = new Queue<BullBatchJobData>('procureflow-match-audit', {
        connection: conn,
      });
      this.queue.on('error', (err) => {
        this.redisReady = false;
        if (!this.warnedOffline) {
          this.warnedOffline = true;
          this.logger.warn(`BullMQ queue error: ${err.message}`);
        }
      });

      this.worker = new Worker<BullBatchJobData>(
        'procureflow-match-audit',
        async (job: Job<BullBatchJobData>) => this.processBullJob(job),
        { connection: conn, concurrency: 2 },
      );
      this.worker.on('error', (err) => {
        this.redisReady = false;
        if (!this.warnedOffline) {
          this.warnedOffline = true;
          this.logger.warn(`BullMQ worker error: ${err.message}`);
        }
      });

      void this.connection.connect().catch(() => {
        this.redisReady = false;
      });
    } catch (error) {
      this.redisReady = false;
      this.logger.warn(
        `Unable to initialize BullMQ batch queue (${error instanceof Error ? error.message : 'unknown error'}); using in-process fallback.`,
      );
    }
  }

  async onModuleDestroy() {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
    if (this.connection) {
      await this.connection
        .quit()
        .catch(() => this.connection?.disconnect());
    }
  }

  getQueueMode(): 'bullmq-redis' | 'in-process' {
    return this.queue && this.redisReady ? 'bullmq-redis' : 'in-process';
  }

  countActiveJobsForOrg(organizationId: string): number {
    this.sweepLocalJobs();
    let count = 0;
    for (const job of this.localJobs.values()) {
      if (
        job.organizationId === organizationId &&
        (job.status === 'queued' || job.status === 'processing')
      ) {
        count++;
      }
    }
    return count;
  }

  private toPublic(state: BatchAuditJobState): PublicBatchAuditJob {
    return {
      jobId: state.jobId,
      status: state.status,
      mode: state.mode,
      progress: state.progress,
      processedCount: state.processedCount,
      totalCount: state.totalCount,
      createdAt: state.createdAt,
      startedAt: state.startedAt,
      completedAt: state.completedAt,
      error: state.error,
      summary: state.summary,
    };
  }

  private sweepLocalJobs() {
    const now = Date.now();
    for (const [id, state] of this.localJobs.entries()) {
      const doneAt = state.completedAt
        ? Date.parse(state.completedAt)
        : Date.parse(state.createdAt);
      if (
        (state.status === 'completed' || state.status === 'failed') &&
        now - doneAt > JOB_TTL_MS
      ) {
        this.localJobs.delete(id);
      }
    }
    if (this.localJobs.size > MAX_RETAINED_JOBS) {
      const oldest = [...this.localJobs.entries()].sort(
        (a, b) => Date.parse(a[1].createdAt) - Date.parse(b[1].createdAt),
      );
      for (let i = 0; i < oldest.length - MAX_RETAINED_JOBS; i++) {
        this.localJobs.delete(oldest[i]![0]);
      }
    }
  }

  private async processBullJob(
    job: Job<BullBatchJobData>,
  ): Promise<BatchAuditJobSummary> {
    const { user, config } = job.data;
    const overview = await this.matchAudit.runBatchAuditWithProgress(
      user,
      config,
      async (processedCount, totalCount) => {
        const progress =
          totalCount > 0
            ? Math.min(99, Math.round((processedCount / totalCount) * 100))
            : 100;
        await job.updateProgress({ processedCount, totalCount, progress });
      },
    );
    const summary: BatchAuditJobSummary = {
      auditedInvoiceCount: Number(overview.kpis.auditedInvoiceCount ?? 0),
      matchedCount: Number(overview.kpis.matchedCount ?? 0),
      flaggedAnomalyCount: Number(overview.kpis.flaggedAnomalyCount ?? 0),
      preventedOverbillingCents: Number(
        overview.kpis.preventedOverbillingCents ?? 0,
      ),
    };
    await job.updateProgress({
      processedCount: summary.auditedInvoiceCount,
      totalCount: summary.auditedInvoiceCount,
      progress: 100,
    });
    return summary;
  }

  async enqueue(
    user: AuthUser,
    config?: MatchEngineConfig,
  ): Promise<PublicBatchAuditJob> {
    if (!QUEUE_RUN_ROLES.includes(user.role)) {
      throw new ForbiddenException(
        'Only Finance, Procurement, and Administrator roles can enqueue batch AI audits',
      );
    }

    this.sweepLocalJobs();

    // Try BullMQ + Redis when connected and healthy
    if (this.queue && this.redisReady) {
      try {
        const bullJob = await Promise.race([
          this.queue.add(
            'batch-3way-audit',
            { organizationId: user.organizationId, user, config },
            {
              removeOnComplete: { age: 1800, count: 200 },
              removeOnFail: { age: 1800, count: 200 },
              attempts: 1,
            },
          ),
          new Promise<never>((_resolve, reject) =>
            setTimeout(() => reject(new Error('Redis enqueue timeout')), 1500),
          ),
        ]);

        const jobId = `bull_${bullJob.id}`;
        return {
          jobId,
          status: 'queued',
          mode: 'bullmq-redis',
          progress: 0,
          processedCount: 0,
          totalCount: 0,
          createdAt: new Date(bullJob.timestamp).toISOString(),
          startedAt: null,
          completedAt: null,
          error: null,
          summary: null,
        };
      } catch (err) {
        this.redisReady = false;
        this.logger.warn(
          `BullMQ enqueue failed (${err instanceof Error ? err.message : 'unknown error'}); executing via in-process async queue.`,
        );
      }
    }

    // Graceful in-process async fallback with identical API contract
    const jobId = `local_${randomUUID()}`;
    const state: BatchAuditJobState = {
      jobId,
      organizationId: user.organizationId,
      status: 'queued',
      mode: 'in-process',
      progress: 0,
      processedCount: 0,
      totalCount: 0,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      error: null,
      summary: null,
    };
    this.localJobs.set(jobId, state);

    setImmediate(() => {
      void this.runLocalJob(jobId, user, config);
    });

    return this.toPublic(state);
  }

  private async runLocalJob(
    jobId: string,
    user: AuthUser,
    config?: MatchEngineConfig,
  ) {
    const state = this.localJobs.get(jobId);
    if (!state) return;
    state.status = 'processing';
    state.startedAt = new Date().toISOString();

    try {
      const overview = await this.matchAudit.runBatchAuditWithProgress(
        user,
        config,
        async (processedCount, totalCount) => {
          state.processedCount = processedCount;
          state.totalCount = totalCount;
          state.progress =
            totalCount > 0
              ? Math.min(99, Math.round((processedCount / totalCount) * 100))
              : 100;
        },
      );
      const auditedInvoiceCount = Number(
        overview.kpis.auditedInvoiceCount ?? 0,
      );
      state.processedCount = auditedInvoiceCount;
      state.totalCount = auditedInvoiceCount;
      state.progress = 100;
      state.status = 'completed';
      state.completedAt = new Date().toISOString();
      state.summary = {
        auditedInvoiceCount,
        matchedCount: Number(overview.kpis.matchedCount ?? 0),
        flaggedAnomalyCount: Number(overview.kpis.flaggedAnomalyCount ?? 0),
        preventedOverbillingCents: Number(
          overview.kpis.preventedOverbillingCents ?? 0,
        ),
      };
    } catch (error) {
      state.status = 'failed';
      state.completedAt = new Date().toISOString();
      state.error =
        error instanceof Error ? error.message : 'Batch audit execution failed';
      this.logger.error(`In-process batch audit job ${jobId} failed`, state.error);
    }
  }

  async getStatus(
    user: AuthUser,
    jobId: string,
  ): Promise<PublicBatchAuditJob> {
    if (!QUEUE_VIEW_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const cleanId = String(jobId ?? '').trim();
    if (!cleanId || cleanId.length > 128) {
      throw new NotFoundException('Batch audit job not found');
    }

    if (cleanId.startsWith('bull_') && this.queue && this.redisReady) {
      const rawBullId = cleanId.slice('bull_'.length);
      const job = await this.queue.getJob(rawBullId);
      if (!job || job.data?.organizationId !== user.organizationId) {
        throw new NotFoundException('Batch audit job not found');
      }

      const rawState = await job.getState();
      const status: BatchAuditJobStatus =
        rawState === 'completed'
          ? 'completed'
          : rawState === 'failed'
            ? 'failed'
            : rawState === 'active'
              ? 'processing'
              : 'queued';

      const progressObj =
        typeof job.progress === 'object' && job.progress
          ? (job.progress as {
              processedCount?: number;
              totalCount?: number;
              progress?: number;
            })
          : {};
      const returnValue = (job.returnvalue ??
        null) as BatchAuditJobSummary | null;

      return {
        jobId: cleanId,
        status,
        mode: 'bullmq-redis',
        progress:
          status === 'completed' ? 100 : Number(progressObj.progress ?? 0),
        processedCount:
          status === 'completed'
            ? Number(
                returnValue?.auditedInvoiceCount ??
                  progressObj.processedCount ??
                  0,
              )
            : Number(progressObj.processedCount ?? 0),
        totalCount:
          status === 'completed'
            ? Number(
                returnValue?.auditedInvoiceCount ?? progressObj.totalCount ?? 0,
              )
            : Number(progressObj.totalCount ?? 0),
        createdAt: new Date(job.timestamp).toISOString(),
        startedAt: job.processedOn
          ? new Date(job.processedOn).toISOString()
          : null,
        completedAt: job.finishedOn
          ? new Date(job.finishedOn).toISOString()
          : null,
        error: status === 'failed' ? (job.failedReason ?? 'Job failed') : null,
        summary: status === 'completed' ? returnValue : null,
      };
    }

    this.sweepLocalJobs();
    const state = this.localJobs.get(cleanId);
    if (!state || state.organizationId !== user.organizationId) {
      throw new NotFoundException('Batch audit job not found');
    }
    return this.toPublic(state);
  }
}
