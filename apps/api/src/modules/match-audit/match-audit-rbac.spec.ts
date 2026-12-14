import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { AttachmentsService } from '../attachments/attachments.service';
import { DemoService } from '../demo/demo.service';
import { InvoicesService } from '../invoices/invoices.service';
import { PurchaseOrdersService } from '../purchase-orders/purchase-orders.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { BatchAuditQueueService } from './batch-audit-queue.service';
import { MatchAuditService } from './match-audit.service';

describe('Security, RBAC, Demo Isolation, and RateLimitGuard', () => {
  it('blocks EMPLOYEE from accessing 3-way match audit overview and blocks PROCUREMENT from executing financial decisions', async () => {
    const service = new MatchAuditService(
      {} as any,
      { record: jest.fn() } as any,
      { notify: jest.fn() } as any,
      {} as any,
    );

    await expect(
      service.overview({
        id: 'u-emp',
        organizationId: 'org-1',
        role: Role.EMPLOYEE,
        name: 'Employee',
        email: 'emp@org.local',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.executeAction(
        {
          id: 'u-proc',
          organizationId: 'org-1',
          role: Role.PROCUREMENT,
          name: 'Procurement',
          email: 'proc@org.local',
        },
        'inv-1',
        { action: 'APPROVE' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents non-demo organizations from using Demo Mode role switching or data reset', async () => {
    const prisma: any = {
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'real-org',
          name: 'Real Customer Corp',
          slug: 'real-customer',
          isDemo: false,
        }),
      },
    };
    const demoService = new DemoService(
      prisma,
      {} as any,
      { record: jest.fn() } as any,
      {} as any,
    );

    const realUser = {
      id: 'u-real',
      organizationId: 'real-org',
      role: Role.EMPLOYEE,
      name: 'Real Employee',
      email: 'user@realcustomer.com',
    };

    await expect(
      demoService.switchRole(realUser, Role.ADMIN, {} as any),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      demoService.resetDemo(realUser, {} as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enforces sliding-window rate limits per IP and returns HTTP 429 with Retry-After', () => {
    RateLimitGuard.resetStoreForTests();
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        limit: 2,
        windowMs: 60_000,
        bucket: 'test:endpoint',
      }),
    } as unknown as Reflector;

    const guard = new RateLimitGuard(reflector);
    const headers: Record<string, string> = {};
    const makeCtx = () =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '203.0.113.42',
            method: 'POST',
            url: '/api/auth/login',
            headers: {},
          }),
          getResponse: () => ({
            setHeader: (k: string, v: string) => {
              headers[k] = v;
            },
          }),
        }),
      }) as any;

    expect(guard.canActivate(makeCtx())).toBe(true);
    expect(guard.canActivate(makeCtx())).toBe(true);

    let thrown: HttpException | undefined;
    try {
      guard.canActivate(makeCtx());
    } catch (err) {
      thrown = err as HttpException;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect(thrown?.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(headers['Retry-After']).toBeDefined();
    RateLimitGuard.resetStoreForTests();
  });

  it('enforces tenant isolation (organizationId scoping) across PR, PO, Invoice, and Attachment reads', async () => {
    const orgBUser = {
      id: 'u-org-b',
      organizationId: 'org-b',
      role: Role.ADMIN,
      name: 'Org B Admin',
      email: 'admin@org-b.local',
    };

    const prPrisma: any = {
      purchaseRequest: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prService = new PurchaseRequestsService(
      prPrisma,
      {} as any,
      {} as any,
      {} as any,
    );
    await expect(prService.get(orgBUser, 'pr-org-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prPrisma.purchaseRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pr-org-a', organizationId: 'org-b' },
      }),
    );

    const poPrisma: any = {
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const poService = new PurchaseOrdersService(poPrisma, {} as any);
    await expect(poService.get(orgBUser, 'po-org-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(poPrisma.purchaseOrder.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'po-org-a', organizationId: 'org-b' },
      }),
    );

    const invPrisma: any = {
      invoice: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const invService = new InvoicesService(invPrisma, {} as any, {} as any);
    await expect(invService.get(orgBUser, 'inv-org-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(invPrisma.invoice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-org-a', organizationId: 'org-b' },
      }),
    );

    const attPrisma: any = {
      attachment: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const attService = new AttachmentsService(attPrisma, {
      get: jest.fn(),
    } as any);
    await expect(
      attService.download(orgBUser, 'att-org-a'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(attPrisma.attachment.findFirst).toHaveBeenCalledWith({
      where: { id: 'att-org-a', organizationId: 'org-b' },
    });
  });

  it('caps RateLimitGuard store size to prevent unbounded memory growth', () => {
    RateLimitGuard.resetStoreForTests();
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        limit: 10,
        windowMs: 60_000,
        bucket: 'test:cap',
      }),
    } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector);

    for (let i = 0; i < 10_050; i++) {
      guard.canActivate({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            ip: `10.0.${Math.floor(i / 255)}.${i % 255}`,
            method: 'GET',
            url: '/api/demo/start',
            headers: {},
          }),
          getResponse: () => ({ setHeader: jest.fn() }),
        }),
      } as any);
    }

    expect((RateLimitGuard as any).store.size).toBeLessThanOrEqual(10_000);
    RateLimitGuard.resetStoreForTests();
  });

  it('enforces per-tenant active batch audit job cap in BatchAuditQueueService', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queue = new BatchAuditQueueService(
      { get: () => '' } as any,
      {
        runBatchAuditWithProgress: jest.fn(async () => {
          await gate;
          return {
            kpis: {
              auditedInvoiceCount: 0,
              matchedCount: 0,
              flaggedAnomalyCount: 0,
              preventedOverbillingCents: 0,
            },
          };
        }),
      } as any,
    );
    const admin = {
      id: 'u-admin',
      organizationId: 'org-cap',
      role: Role.ADMIN,
      name: 'Admin',
      email: 'admin@org.local',
    };

    for (let i = 0; i < 5; i++) {
      await queue.enqueue(admin);
    }

    let thrown: HttpException | undefined;
    try {
      await queue.enqueue(admin);
    } catch (err) {
      thrown = err as HttpException;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect(thrown?.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);

    release();
    await new Promise((r) => setTimeout(r, 30));
    await queue.onModuleDestroy();
  });
});
