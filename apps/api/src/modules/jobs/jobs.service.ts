import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConnectionOptions, Queue, Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaService } from '../../common/database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface RedisHealthSnapshot {
  configured: boolean;
  status: 'connected' | 'not_configured' | 'degraded';
  latencyMs: number | null;
}

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private queue?: Queue;
  private worker?: Worker;
  private queueConnection?: IORedis;
  private workerConnection?: IORedis;
  private redisConfigured = false;
  private queueRedisReady = false;
  private workerRedisReady = false;
  private warnedOffline = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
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
      this.queueConnection &&
        (this.queueRedisReady || this.queueConnection.status === 'ready'),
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
        'REDIS_URL not configured; reminder queues disabled (in-process async fallback active).',
      );
      return;
    }

    this.redisConfigured = true;
    // Dedicated non-blocking IORedis connection for Queue & ping health checks
    this.queueConnection = this.createRedisConnection(redisUrl);
    // Dedicated blocking IORedis connection for BullMQ Worker
    this.workerConnection = this.createRedisConnection(redisUrl);

    this.queueConnection.on('ready', () => {
      this.queueRedisReady = true;
      if (this.workerRedisReady) {
        this.warnedOffline = false;
      }
    });
    this.queueConnection.on('close', () => {
      this.queueRedisReady = false;
    });
    this.queueConnection.on('end', () => {
      this.queueRedisReady = false;
    });
    this.queueConnection.on('error', (err) => {
      this.queueRedisReady = this.queueConnection?.status === 'ready';
      this.warnOfflineOnce(`Redis queue connection error: ${err.message}`);
    });

    this.workerConnection.on('ready', () => {
      this.workerRedisReady = true;
      if (this.queueRedisReady) {
        this.warnedOffline = false;
      }
    });
    this.workerConnection.on('close', () => {
      this.workerRedisReady = false;
    });
    this.workerConnection.on('end', () => {
      this.workerRedisReady = false;
    });
    this.workerConnection.on('error', (err) => {
      this.workerRedisReady = this.workerConnection?.status === 'ready';
      this.warnOfflineOnce(`Redis worker connection error: ${err.message}`);
    });

    this.queue = new Queue('procureflow', {
      connection: this.queueConnection as unknown as ConnectionOptions,
      skipVersionCheck: true,
    });
    this.queue.on('error', (err) => {
      this.queueRedisReady = this.queueConnection?.status === 'ready';
      this.warnOfflineOnce(`BullMQ queue error: ${err.message}`);
    });

    this.worker = new Worker(
      'procureflow',
      async (job: Job) => this.process(job),
      {
        connection: this.workerConnection as unknown as ConnectionOptions,
        concurrency: 4,
        skipVersionCheck: true,
      },
    );
    this.worker.on('error', (err) => {
      this.workerRedisReady = this.workerConnection?.status === 'ready';
      this.warnOfflineOnce(`BullMQ worker error: ${err.message}`);
    });
    this.worker.on('failed', (job, err) =>
      this.logger.error(`Job ${job?.id} failed: ${err.message}`),
    );

    void this.queueConnection.connect().catch(() => {
      this.queueRedisReady = false;
    });
    void this.workerConnection.connect().catch(() => {
      this.workerRedisReady = false;
    });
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

  async pingRedis(): Promise<RedisHealthSnapshot> {
    if (!this.redisConfigured || !this.queueConnection) {
      return { configured: false, status: 'not_configured', latencyMs: null };
    }
    if (!this.isQueueRedisReady()) {
      return { configured: true, status: 'degraded', latencyMs: null };
    }
    const start = Date.now();
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.queueConnection.ping(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Redis ping timeout')), 1000);
        }),
      ]);
      this.queueRedisReady = true;
      return {
        configured: true,
        status: 'connected',
        latencyMs: Date.now() - start,
      };
    } catch {
      this.queueRedisReady = this.queueConnection?.status === 'ready';
      return { configured: true, status: 'degraded', latencyMs: null };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async enqueueApprovalReminder(
    data: { organizationId: string; requestId: string; userId: string },
    delay = 86400000,
  ) {
    if (!this.queue || !this.isQueueRedisReady()) return null;
    try {
      return await this.queue.add('approval-reminder', data, {
        delay,
        removeOnComplete: 100,
        removeOnFail: 100,
      });
    } catch {
      return null;
    }
  }

  async enqueueRfqDeadlineReminder(
    data: { organizationId: string; rfqId: string; userId: string },
    delay = 3600000,
  ) {
    if (!this.queue || !this.isQueueRedisReady()) return null;
    try {
      return await this.queue.add('rfq-deadline-reminder', data, {
        delay,
        removeOnComplete: 100,
        removeOnFail: 100,
      });
    } catch {
      return null;
    }
  }

  private async process(job: Job) {
    if (job.name === 'approval-reminder') {
      const data = job.data as any;
      const request = await this.prisma.purchaseRequest.findFirst({
        where: {
          id: data.requestId,
          organizationId: data.organizationId,
          status: 'PENDING_APPROVAL',
        },
        include: { requester: true },
      });
      if (request) {
        await this.notifications.notify({
          organizationId: data.organizationId,
          userId: data.userId,
          type: 'APPROVAL_REQUESTED',
          title: 'Approval reminder',
          body: `${request.title} is still waiting for approval.`,
        });
      }
    }
    if (job.name === 'rfq-deadline-reminder') {
      const data = job.data as any;
      const rfq = await this.prisma.rfq.findFirst({
        where: {
          id: data.rfqId,
          organizationId: data.organizationId,
          status: 'OPEN',
        },
      });
      if (rfq) {
        await this.notifications.notify({
          organizationId: data.organizationId,
          userId: data.userId,
          type: 'RFQ_DEADLINE',
          title: 'RFQ deadline approaching',
          body: `${rfq.number} is approaching its response deadline.`,
        });
      }
    }
  }
}
