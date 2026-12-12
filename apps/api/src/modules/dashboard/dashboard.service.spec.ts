import { Role } from '@prisma/client';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  it('builds analytics cleanly from Prisma Invoice rows using invoiceNumber', async () => {
    const prisma: any = {
      purchaseRequest: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([]),
      },
      rfq: { count: jest.fn().mockResolvedValue(1) },
      vendorQuote: { count: jest.fn().mockResolvedValue(1) },
      purchaseOrder: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'po-1',
            vendor: { id: 'v-1', displayName: 'PT Nusantara Cloud Systems' },
            items: [{ quantityOrdered: 2, unitPriceCents: BigInt(10_500_000_00) }],
          },
        ]),
      },
      invoice: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'inv-1',
            invoiceNumber: 'INV-2026-4109',
            totalCents: BigInt(28_800_000_00),
            status: 'DISCREPANCY',
            vendor: { id: 'v-1', displayName: 'PT Nusantara Cloud Systems' },
            matchAudit: {
              matchStatus: 'MISMATCH',
              severity: 'CRITICAL',
              riskScore: 88,
              preventedOverbillingCents: BigInt(7_800_000_00),
            },
          },
        ]),
      },
      budget: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'b-1',
            name: 'Cloud Infrastructure',
            fiscalYear: 2026,
            allocatedCents: BigInt(100_000_000_00),
            committedCents: BigInt(21_000_000_00),
            verifiedCents: BigInt(10_000_000_00),
            department: { name: 'Engineering' },
            _count: { requests: 2, invoices: 1 },
          },
        ]),
      },
      user: { count: jest.fn().mockResolvedValue(5) },
      vendor: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'v-1',
            displayName: 'PT Nusantara Cloud Systems',
            _count: { pos: 1, invoices: 1 },
          },
        ]),
      },
    };

    const service = new DashboardService(prisma);
    const result = await service.get({
      id: 'u-1',
      organizationId: 'org-1',
      role: Role.ADMIN,
      email: 'admin@demo.local',
      name: 'Admin',
      departmentId: undefined,
    });

    expect(result.analytics.invoiceBreakdown).toEqual([
      expect.objectContaining({
        id: 'inv-1',
        number: 'INV-2026-4109',
        shortLabel: '#4109',
        flagged: true,
        riskScore: 88,
      }),
    ]);
    expect(result.analytics.keySuppliers[0]).toEqual(
      expect.objectContaining({
        id: 'v-1',
        label: 'Nusantara',
        highlight: true,
      }),
    );
  });

  it('highlights the leading supplier instead of Others when more than 3 vendors have spend', async () => {
    const prisma: any = {
      purchaseRequest: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      rfq: { count: jest.fn().mockResolvedValue(0) },
      vendorQuote: { count: jest.fn().mockResolvedValue(0) },
      purchaseOrder: {
        count: jest.fn().mockResolvedValue(4),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'po-1',
            vendor: { id: 'v-1', displayName: 'PT Alpha' },
            items: [{ quantityOrdered: 4, unitPriceCents: BigInt(10_000_000_00) }],
          },
          {
            id: 'po-2',
            vendor: { id: 'v-2', displayName: 'PT Beta' },
            items: [{ quantityOrdered: 3, unitPriceCents: BigInt(10_000_000_00) }],
          },
          {
            id: 'po-3',
            vendor: { id: 'v-3', displayName: 'PT Gamma' },
            items: [{ quantityOrdered: 2, unitPriceCents: BigInt(10_000_000_00) }],
          },
          {
            id: 'po-4',
            vendor: { id: 'v-4', displayName: 'PT Delta' },
            items: [{ quantityOrdered: 1, unitPriceCents: BigInt(10_000_000_00) }],
          },
        ]),
      },
      invoice: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      budget: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: { count: jest.fn().mockResolvedValue(1) },
      vendor: {
        count: jest.fn().mockResolvedValue(4),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const service = new DashboardService(prisma);
    const result = await service.get({
      id: 'u-1',
      organizationId: 'org-1',
      role: Role.ADMIN,
      email: 'admin@demo.local',
      name: 'Admin',
      departmentId: undefined,
    });

    expect(result.analytics.keySuppliers[0]?.id).toBe('v-1');
    expect(result.analytics.keySuppliers[0]?.highlight).toBe(true);
    const others = result.analytics.keySuppliers.find((s: any) => s.id === 'others');
    expect(others?.highlight).toBeUndefined();
  });
});
