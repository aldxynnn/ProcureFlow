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
  private connection?: IORedis;
  private redisConfigured = false;
  private redisReady = false;
  private warnedOffline = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim();
    if (!redisUrl) {
      this.logger.log(
        'REDIS_URL not configured; reminder queues disabled (in-process async fallback active).',
      );
      return;
    }

    this.redisConfigured = true;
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
    });
    this.connection.on('close', () => {
      this.redisReady = false;
    });
    this.connection.on('error', (err) => {
      this.redisReady = false;
      if (!this.warnedOffline) {
        this.warnedOffline = true;
        this.logger.warn(`Redis connection error: ${err.message}`);
      }
    });

    const conn = this.connection as unknown as ConnectionOptions;
    this.queue = new Queue('procureflow', { connection: conn });
    this.queue.on('error', (err) => {
      this.redisReady = false;
      if (!this.warnedOffline) {
        this.warnedOffline = true;
        this.logger.warn(`BullMQ queue error: ${err.message}`);
      }
    });

    this.worker = new Worker(
      'procureflow',
      async (job: Job) => this.process(job),
      { connection: conn, concurrency: 4 },
    );
    this.worker.on('error', (err) => {
      this.redisReady = false;
      if (!this.warnedOffline) {
        this.warnedOffline = true;
        this.logger.warn(`BullMQ worker error: ${err.message}`);
      }
    });
    this.worker.on('failed', (job, err) =>
      this.logger.error(`Job ${job?.id} failed: ${err.message}`),
    );

    void this.connection.connect().catch(() => {
      this.redisReady = false;
    });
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

  async pingRedis(): Promise<RedisHealthSnapshot> {
    if (!this.redisConfigured || !this.connection) {
      return { configured: false, status: 'not_configured', latencyMs: null };
    }
    if (!this.redisReady) {
      return { configured: true, status: 'degraded', latencyMs: null };
    }
    const start = Date.now();
    try {
      await Promise.race([
        this.connection.ping(),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => reject(new Error('Redis ping timeout')), 1000),
        ),
      ]);
      return {
        configured: true,
        status: 'connected',
        latencyMs: Date.now() - start,
      };
    } catch {
      this.redisReady = false;
      return { configured: true, status: 'degraded', latencyMs: null };
    }
  }

  async enqueueApprovalReminder(
    data: { organizationId: string; requestId: string; userId: string },
    delay = 86400000,
  ) {
    if (!this.queue || !this.redisReady) return null;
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
    if (!this.queue || !this.redisReady) return null;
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
