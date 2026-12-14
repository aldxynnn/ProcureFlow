import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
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
const MAX_ACTIVE_JOBS_PER_ORG = 5;
const JOB_TTL_MS = 30 * 60_000;
const REDIS_ENQUEUE_TIMEOUT_MS = 2500;
const REDIS_STATUS_TIMEOUT_MS = 3000;
const REDIS_RECONNECT_WAIT_MS = 2500;
const REDIS_STATUS_RETRY_DELAY_MS = 250;

@Injectable()
export class BatchAuditQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BatchAuditQueueService.name);
  private readonly localJobs = new Map<string, BatchAuditJobState>();
  private readonly bullJobSnapshots = new Map<string, BatchAuditJobState>();
  private queue?: Queue<BullBatchJobData>;
  private worker?: Worker<BullBatchJobData>;
  private queueConnection?: IORedis;
  private workerConnection?: IORedis;
  private queueRedisReady = false;
  private workerRedisReady = false;
  private warnedOffline = false;

  constructor(
    private readonly config: ConfigService,
    private readonly matchAudit: MatchAuditService,
  ) {}

  private createRedisConnection(redisUrl: string): IORedis {
    return new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      connectTimeout: 2500,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy: (times) => {
        if (times > 5) return Math.min(times * 5000, 30_000);
        return Math.min(times * 500, 2500);
      },
    });
  }

  private isQueueRedisReady(): boolean {
    return Boolean(
      this.queue &&
        (this.queueRedisReady || this.queueConnection?.status === 'ready'),
    );
  }

  private isWorkerRedisReady(): boolean {
    return Boolean(
      this.worker &&
        (this.workerRedisReady || this.workerConnection?.status === 'ready'),
    );
  }

  private warnOfflineOnce(message: string) {
    if (!this.warnedOffline) {
      this.warnedOffline = true;
      this.logger.warn(message);
    }
  }

  private async closeConnection(conn?: IORedis) {
    if (!conn) return;
    if (conn.status === 'ready') {
      await conn.quit().catch(() => conn.disconnect());
      return;
    }
    conn.disconnect();
  }

  private silenceBullInternalErrors(target: unknown) {
    const internals = target as {
      connection?: { on?: (event: string, fn: () => void) => void };
      blockingConnection?: { on?: (event: string, fn: () => void) => void };
    } | null;
    internals?.connection?.on?.('error', () => undefined);
    internals?.blockingConnection?.on?.('error', () => undefined);
  }

  onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim();
    if (!redisUrl) {
      this.logger.log(
        'REDIS_URL unset; batch audit queue operating in graceful in-process async mode.',
      );
      return;
    }

    try {
      // Dedicated non-blocking IORedis connection for Queue (add / getJob)
      this.queueConnection = this.createRedisConnection(redisUrl);
      // Dedicated blocking IORedis connection for BullMQ Worker
      this.workerConnection = this.createRedisConnection(redisUrl);

      this.queueConnection.on('ready', () => {
        this.queueRedisReady = true;
        if (this.workerRedisReady) {
          this.warnedOffline = false;
        }
        this.logger.log('BullMQ batch audit queue client connected to Redis.');
      });
      this.queueConnection.on('close', () => {
        this.queueRedisReady = false;
      });
      this.queueConnection.on('end', () => {
        this.queueRedisReady = false;
      });
      this.queueConnection.on('error', (err) => {
        this.queueRedisReady = this.queueConnection?.status === 'ready';
        this.warnOfflineOnce(
          `Redis queue connection error for batch audit (${err.message}); falling back when unavailable.`,
        );
      });

      this.workerConnection.on('ready', () => {
        this.workerRedisReady = true;
        if (this.queueRedisReady) {
          this.warnedOffline = false;
        }
        this.logger.log('BullMQ batch audit worker connected to Redis.');
      });
      this.workerConnection.on('close', () => {
        this.workerRedisReady = false;
      });
      this.workerConnection.on('end', () => {
        this.workerRedisReady = false;
      });
      this.workerConnection.on('error', (err) => {
        this.workerRedisReady = this.workerConnection?.status === 'ready';
        this.warnOfflineOnce(
          `Redis worker connection error for batch audit (${err.message}); falling back when unavailable.`,
        );
      });

      this.queue = new Queue<BullBatchJobData>('procureflow-match-audit', {
        connection: this.queueConnection as unknown as ConnectionOptions,
        skipVersionCheck: true,
      });
      this.queue.on('error', (err) => {
        this.queueRedisReady = this.queueConnection?.status === 'ready';
        this.warnOfflineOnce(`BullMQ queue error: ${err.message}`);
      });

      this.worker = new Worker<BullBatchJobData>(
        'procureflow-match-audit',
        async (job: Job<BullBatchJobData>) => this.processBullJob(job),
        {
          connection: this.workerConnection as unknown as ConnectionOptions,
          concurrency: 2,
          skipVersionCheck: true,
        },
      );
      this.worker.on('error', (err) => {
        this.workerRedisReady = this.workerConnection?.status === 'ready';
        this.warnOfflineOnce(`BullMQ worker error: ${err.message}`);
      });

      void this.queueConnection.connect().catch(() => {
        this.queueRedisReady = false;
      });
      void this.workerConnection.connect().catch(() => {
        this.workerRedisReady = false;
      });
    } catch (error) {
      this.queueRedisReady = false;
      this.workerRedisReady = false;
      this.logger.warn(
        `Unable to initialize BullMQ batch queue (${error instanceof Error ? error.message : 'unknown error'}); using in-process fallback.`,
      );
    }
  }

  async onModuleDestroy() {
    this.silenceBullInternalErrors(this.worker);
    this.silenceBullInternalErrors(this.queue);
    await this.worker?.close(true).catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
    await Promise.all([
      this.closeConnection(this.workerConnection),
      this.closeConnection(this.queueConnection),
    ]);
  }

  getQueueMode(): 'bullmq-redis' | 'in-process' {
    return this.isQueueRedisReady() && this.isWorkerRedisReady()
      ? 'bullmq-redis'
      : 'in-process';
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
    for (const job of this.bullJobSnapshots.values()) {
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

  private sweepJobMap(map: Map<string, BatchAuditJobState>) {
    const now = Date.now();
    for (const [id, state] of map.entries()) {
      const doneAt = state.completedAt
        ? Date.parse(state.completedAt)
        : Date.parse(state.createdAt);
      if (
        (state.status === 'completed' || state.status === 'failed') &&
        now - doneAt > JOB_TTL_MS
      ) {
        map.delete(id);
      }
    }
    if (map.size > MAX_RETAINED_JOBS) {
      const oldest = [...map.entries()].sort(
        (a, b) => Date.parse(a[1].createdAt) - Date.parse(b[1].createdAt),
      );
      for (let i = 0; i < oldest.length - MAX_RETAINED_JOBS; i++) {
        map.delete(oldest[i]![0]);
      }
    }
  }

  private sweepLocalJobs() {
    this.sweepJobMap(this.localJobs);
    this.sweepJobMap(this.bullJobSnapshots);
  }

  private upsertBullSnapshot(
    jobId: string,
    organizationId: string,
    patch: Partial<Omit<BatchAuditJobState, 'jobId' | 'organizationId' | 'mode'>>,
  ) {
    const existing = this.bullJobSnapshots.get(jobId);
    const next: BatchAuditJobState = {
      jobId,
      organizationId,
      mode: 'bullmq-redis',
      status: existing?.status ?? 'queued',
      progress: existing?.progress ?? 0,
      processedCount: existing?.processedCount ?? 0,
      totalCount: existing?.totalCount ?? 0,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      startedAt: existing?.startedAt ?? null,
      completedAt: existing?.completedAt ?? null,
      error: existing?.error ?? null,
      summary: existing?.summary ?? null,
      ...patch,
    };
    this.bullJobSnapshots.set(jobId, next);
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    message: string,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async waitForQueueReady(maxWaitMs: number): Promise<boolean> {
    if (this.isQueueRedisReady()) return true;
    const conn = this.queueConnection;
    if (!conn || typeof conn.on !== 'function') return false;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ready: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        conn.off('ready', onReady);
        resolve(ready);
      };
      const onReady = () => {
        this.queueRedisReady = true;
        finish(true);
      };
      const timer = setTimeout(() => finish(this.isQueueRedisReady()), maxWaitMs);
      conn.on('ready', onReady);
    });
  }

  private async processBullJob(
    job: Job<BullBatchJobData>,
  ): Promise<BatchAuditJobSummary> {
    const { user, config, organizationId } = job.data;
    const cleanId = `bull_${job.id}`;
    const startedAt = new Date().toISOString();
    this.upsertBullSnapshot(cleanId, organizationId, {
      status: 'processing',
      createdAt: new Date(job.timestamp).toISOString(),
      startedAt,
    });

    try {
      const overview = await this.matchAudit.runBatchAuditWithProgress(
        user,
        config,
        async (processedCount, totalCount) => {
          const progress =
            totalCount > 0
              ? Math.min(99, Math.round((processedCount / totalCount) * 100))
              : 100;
          this.upsertBullSnapshot(cleanId, organizationId, {
            status: 'processing',
            processedCount,
            totalCount,
            progress,
          });
          await job
            .updateProgress({ processedCount, totalCount, progress })
            .catch((err) => {
              this.logger.warn(
                `Transient progress update error for ${cleanId}: ${err instanceof Error ? err.message : 'unknown error'}`,
              );
            });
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
      this.upsertBullSnapshot(cleanId, organizationId, {
        status: 'completed',
        processedCount: summary.auditedInvoiceCount,
        totalCount: summary.auditedInvoiceCount,
        progress: 100,
        completedAt: new Date().toISOString(),
        error: null,
        summary,
      });
      await job
        .updateProgress({
          processedCount: summary.auditedInvoiceCount,
          totalCount: summary.auditedInvoiceCount,
          progress: 100,
        })
        .catch(() => undefined);
      return summary;
    } catch (error) {
      this.upsertBullSnapshot(cleanId, organizationId, {
        status: 'failed',
        completedAt: new Date().toISOString(),
        error:
          error instanceof Error ? error.message : 'Batch audit execution failed',
      });
      throw error;
    }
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

    if (
      this.countActiveJobsForOrg(user.organizationId) >= MAX_ACTIVE_JOBS_PER_ORG
    ) {
      throw new HttpException(
        {
          message:
            'Too many concurrent batch audit jobs are active for this workspace. Wait for a running job to complete.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.sweepLocalJobs();

    // Try BullMQ + Redis when both queue and worker connections are healthy
    if (this.queue && this.isQueueRedisReady() && this.isWorkerRedisReady()) {
      try {
        const bullJob = await this.withTimeout(
          this.queue.add(
            'batch-3way-audit',
            { organizationId: user.organizationId, user, config },
            {
              removeOnComplete: { age: 1800, count: 200 },
              removeOnFail: { age: 1800, count: 200 },
              attempts: 1,
            },
          ),
          REDIS_ENQUEUE_TIMEOUT_MS,
          'Redis enqueue timeout',
        );

        const jobId = `bull_${bullJob.id}`;
        const createdAt = new Date(bullJob.timestamp).toISOString();
        this.upsertBullSnapshot(jobId, user.organizationId, {
          status: 'queued',
          progress: 0,
          processedCount: 0,
          totalCount: 0,
          createdAt,
          startedAt: null,
          completedAt: null,
          error: null,
          summary: null,
        });

        return {
          jobId,
          status: 'queued',
          mode: 'bullmq-redis',
          progress: 0,
          processedCount: 0,
          totalCount: 0,
          createdAt,
          startedAt: null,
          completedAt: null,
          error: null,
          summary: null,
        };
      } catch (err) {
        this.queueRedisReady = this.queueConnection?.status === 'ready';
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

  private async fetchBullJobFromRedis(
    cleanId: string,
    rawBullId: string,
    organizationId: string,
  ): Promise<PublicBatchAuditJob> {
    if (!this.queue) {
      throw new NotFoundException('Batch audit job not found');
    }

    const job = await this.withTimeout(
      this.queue.getJob(rawBullId),
      REDIS_STATUS_TIMEOUT_MS,
      'Redis job status lookup timeout',
    );
    if (!job || job.data?.organizationId !== organizationId) {
      throw new NotFoundException('Batch audit job not found');
    }

    const rawState = await this.withTimeout(
      job.getState(),
      REDIS_STATUS_TIMEOUT_MS,
      'Redis job state lookup timeout',
    );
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

    const result: PublicBatchAuditJob = {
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

    this.upsertBullSnapshot(cleanId, organizationId, result);
    return result;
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

    this.sweepLocalJobs();

    // Never fall through to localJobs for bull_* IDs: transient Redis reconnects
    // must not surface as a false 404 NotFoundException.
    if (cleanId.startsWith('bull_')) {
      if (!this.queue) {
        throw new NotFoundException('Batch audit job not found');
      }

      const rawBullId = cleanId.slice('bull_'.length);
      if (!rawBullId) {
        throw new NotFoundException('Batch audit job not found');
      }

      const getTenantSnapshot = () => {
        const snapshot = this.bullJobSnapshots.get(cleanId);
        return snapshot && snapshot.organizationId === user.organizationId
          ? snapshot
          : undefined;
      };

      if (!this.isQueueRedisReady()) {
        const reconnected = await this.waitForQueueReady(
          REDIS_RECONNECT_WAIT_MS,
        );
        if (!reconnected) {
          const snapshot = getTenantSnapshot();
          if (snapshot) {
            return this.toPublic(snapshot);
          }
          throw new ServiceUnavailableException(
            'Batch audit queue is reconnecting to Redis. Please retry shortly.',
          );
        }
      }

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return await this.fetchBullJobFromRedis(
            cleanId,
            rawBullId,
            user.organizationId,
          );
        } catch (err) {
          if (err instanceof NotFoundException) {
            throw err;
          }
          this.queueRedisReady = this.queueConnection?.status === 'ready';
          if (attempt === 0) {
            await new Promise((resolve) =>
              setTimeout(resolve, REDIS_STATUS_RETRY_DELAY_MS),
            );
            continue;
          }
          this.logger.warn(
            `Transient Redis lookup failure for ${cleanId}: ${err instanceof Error ? err.message : 'unknown error'}`,
          );
          const snapshot = getTenantSnapshot();
          if (snapshot) {
            return this.toPublic(snapshot);
          }
          throw new ServiceUnavailableException(
            'Batch audit queue is temporarily unavailable. Please retry shortly.',
          );
        }
      }
    }

    const state = this.localJobs.get(cleanId);
    if (!state || state.organizationId !== user.organizationId) {
      throw new NotFoundException('Batch audit job not found');
    }
    return this.toPublic(state);
  }
}
