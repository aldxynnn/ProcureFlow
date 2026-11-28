import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { SetupService } from './setup.service';

describe('SetupService', () => {
  const audit: any = { record: jest.fn() };

  function makeConfig(values: Record<string, string | undefined> = {}): any {
    return {
      get: jest.fn((key: string) => values[key]),
    };
  }

  function makeTx() {
    return {
      organization: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({
          id: 'org-1',
          name: 'Beta Corp',
          slug: 'beta-corp',
        }),
      },
      department: {
        create: jest.fn().mockResolvedValue({
          id: 'dept-1',
          organizationId: 'org-1',
          name: 'Engineering',
          code: 'ENG',
        }),
      },
      user: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: `user-${data.role.toLowerCase()}`,
          name: data.name,
          email: data.email,
          role: data.role,
          organizationId: data.organizationId,
          departmentId: data.departmentId,
        })),
      },
      budget: { create: jest.fn().mockResolvedValue({ id: 'budget-1' }) },
      vendor: { create: jest.fn().mockResolvedValue({ id: 'vendor-1' }) },
      purchaseRequest: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: `pr-${data.status}`,
          title: data.title,
        })),
      },
      notification: { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) },
      approval: { create: jest.fn().mockResolvedValue({ id: 'approval-1' }) },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows creating a new workspace even when other organizations already exist', async () => {
    const tx = makeTx();
    const prisma: any = {
      organization: { count: jest.fn().mockResolvedValue(2) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };

    const service = new SetupService(prisma, makeConfig(), audit);
    const result = await service.initialize({
      organizationName: 'Beta Corp',
      organizationSlug: 'beta-corp',
      adminName: 'Rafi Akbar',
      adminEmail: 'rafi@betacorp.com',
      adminPassword: 'Password123!',
      departmentName: 'Engineering',
      departmentCode: 'ENG',
    });

    expect(result.organization.slug).toBe('beta-corp');
    expect(result.admin.role).toBe(Role.ADMIN);
    expect(result.starterAccounts).toEqual([]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        action: 'CREATE_WORKSPACE',
      }),
    );
  });

  it('throws ConflictException when organization slug already exists', async () => {
    const tx = makeTx();
    tx.organization.create.mockRejectedValue({ code: 'P2002' });
    const prisma: any = {
      organization: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };

    const service = new SetupService(prisma, makeConfig(), audit);
    await expect(
      service.initialize({
        organizationName: 'Acme Duplicate',
        organizationSlug: 'acme',
        adminName: 'User',
        adminEmail: 'user@acme.com',
        adminPassword: 'Password123!',
        departmentName: 'Operations',
        departmentCode: 'OPS',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('blocks additional workspaces when ALLOW_PUBLIC_REGISTRATION is false, but allows first-run setup', async () => {
    const tx = makeTx();
    const prismaExisting: any = {
      organization: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const restrictedService = new SetupService(
      prismaExisting,
      makeConfig({ ALLOW_PUBLIC_REGISTRATION: 'false' }),
      audit,
    );

    await expect(
      restrictedService.initialize({
        organizationName: 'Second Org',
        organizationSlug: 'second-org',
        adminName: 'User',
        adminEmail: 'user@second.com',
        adminPassword: 'Password123!',
        departmentName: 'Ops',
        departmentCode: 'OPS',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const prismaEmpty: any = {
      organization: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const firstRunService = new SetupService(
      prismaEmpty,
      makeConfig({ ALLOW_PUBLIC_REGISTRATION: 'false' }),
      audit,
    );

    const res = await firstRunService.initialize({
      organizationName: 'First Org',
      organizationSlug: 'first-org',
      adminName: 'Admin',
      adminEmail: 'admin@first.com',
      adminPassword: 'Password123!',
      departmentName: 'Engineering',
      departmentCode: 'ENG',
    });
    expect(res.organization.slug).toBe('beta-corp');
  });

  it('seeds starter accounts, budgets, vendors, and purchase requests when includeSampleData is true', async () => {
    const tx = makeTx();
    const prisma: any = {
      organization: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };

    const service = new SetupService(prisma, makeConfig(), audit);
    const result = await service.initialize({
      organizationName: 'Beta Corp',
      organizationSlug: 'beta-corp',
      adminName: 'Rafi Akbar',
      adminEmail: 'rafi@betacorp.com',
      adminPassword: 'Password123!',
      departmentName: 'Engineering',
      departmentCode: 'ENG',
      includeSampleData: true,
    });

    expect(result.starterAccounts).toHaveLength(4);
    expect(result.starterAccounts.map((a) => a.role)).toEqual([
      Role.MANAGER,
      Role.EMPLOYEE,
      Role.PROCUREMENT,
      Role.FINANCE,
    ]);
    expect(tx.budget.create).toHaveBeenCalledTimes(2);
    expect(tx.vendor.create).toHaveBeenCalledTimes(3);
    expect(tx.purchaseRequest.create).toHaveBeenCalledTimes(2);
    expect(tx.approval.create).toHaveBeenCalledTimes(1);
    expect(tx.notification.create).toHaveBeenCalledTimes(1);
  });
});
