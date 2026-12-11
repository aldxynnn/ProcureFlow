import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { AuthUser } from '../../common/auth/types';
import { Role } from '@prisma/client';
import { serializeBigInt } from '../../common/utils/bigint';
import { ROLE_RESPONSIBILITIES } from './role-responsibilities';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(user: AuthUser) {
    const tenant = { organizationId: user.organizationId };
    const isManager = user.role === Role.MANAGER;
    const canProcure =
      user.role === Role.PROCUREMENT || user.role === Role.ADMIN;
    const canFinance = user.role === Role.FINANCE || user.role === Role.ADMIN;
    const canSeeRequests = user.role !== Role.FINANCE;

    const requestWhere =
      user.role === Role.EMPLOYEE
        ? { ...tenant, requesterId: user.id }
        : user.role === Role.MANAGER
          ? {
              ...tenant,
              OR: [
                { requesterId: user.id },
                { requester: { managerId: user.id } },
              ],
            }
          : user.role === Role.PROCUREMENT
            ? { ...tenant, status: 'APPROVED' as const }
            : tenant;

    const activePoWhere =
      user.role === Role.MANAGER
        ? {
            ...tenant,
            sourceQuote: {
              rfq: { purchaseRequest: { requester: { managerId: user.id } } },
            },
            status: { in: ['ISSUED', 'PARTIALLY_RECEIVED'] as any },
          }
        : {
            ...tenant,
            status: { in: ['ISSUED', 'PARTIALLY_RECEIVED'] as any },
          };

    const [
      pendingApprovals,
      visibleRequests,
      approvedRequests,
      openRfqs,
      quotes,
      activePurchaseOrders,
      pendingPurchaseOrders,
      invoices,
      budgetsCount,
      userCount,
      vendorCount,
      recentRequests,
      activePoRows,
      allBudgets,
      allPos,
      allInvoices,
      allVendors,
    ] = await Promise.all([
      user.role === Role.EMPLOYEE
        ? this.prisma.purchaseRequest.count({
            where: {
              ...tenant,
              requesterId: user.id,
              status: 'PENDING_APPROVAL',
            },
          })
        : isManager || user.role === Role.ADMIN
          ? this.prisma.purchaseRequest.count({
              where: {
                ...tenant,
                status: 'PENDING_APPROVAL',
                ...(isManager ? { requester: { managerId: user.id } } : {}),
              },
            })
          : Promise.resolve(0),
      canSeeRequests
        ? this.prisma.purchaseRequest.count({ where: requestWhere })
        : Promise.resolve(0),
      canSeeRequests
        ? this.prisma.purchaseRequest.count({
            where: { ...requestWhere, status: 'APPROVED' } as any,
          })
        : Promise.resolve(0),
      canProcure
        ? this.prisma.rfq.count({ where: { ...tenant, status: 'OPEN' } })
        : Promise.resolve(0),
      canProcure
        ? this.prisma.vendorQuote.count({
            where: {
              ...tenant,
              status: 'SUBMITTED',
              rfq: { status: 'OPEN' },
            },
          })
        : Promise.resolve(0),
      canProcure || canFinance || isManager
        ? this.prisma.purchaseOrder.count({ where: activePoWhere as any })
        : Promise.resolve(0),
      user.role === Role.MANAGER || canFinance
        ? this.prisma.purchaseOrder.count({
            where: {
              ...tenant,
              status: 'DRAFT',
              approvedAt: null,
              ...(isManager
                ? {
                    sourceQuote: {
                      rfq: {
                        purchaseRequest: {
                          requester: { managerId: user.id },
                        },
                      },
                    },
                  }
                : {}),
            } as any,
          })
        : Promise.resolve(0),
      canFinance || user.role === Role.PROCUREMENT
        ? this.prisma.invoice.count({
            where: {
              ...tenant,
              status: { in: ['SUBMITTED', 'DISCREPANCY', 'VERIFIED'] },
            },
          })
        : Promise.resolve(0),
      this.prisma.budget.count({ where: tenant }),
      user.role === Role.ADMIN
        ? this.prisma.user.count({ where: tenant })
        : Promise.resolve(0),
      canProcure || user.role === Role.FINANCE
        ? this.prisma.vendor.count({ where: { ...tenant, isActive: true } })
        : Promise.resolve(0),
      canSeeRequests
        ? this.prisma.purchaseRequest.findMany({
            where: requestWhere as any,
            include: { requester: { select: { name: true } }, department: true },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      canProcure
        ? this.prisma.purchaseOrder.findMany({
            where: {
              ...tenant,
              status: { in: ['ISSUED', 'PARTIALLY_RECEIVED'] },
            },
            include: { items: true },
          })
        : Promise.resolve([]),
      user.role === Role.EMPLOYEE
        ? Promise.resolve([])
        : this.prisma.budget.findMany({
            where: tenant,
            include: {
              department: true,
              _count: { select: { requests: true, invoices: true } },
            },
            orderBy: { updatedAt: 'desc' },
            take: 8,
          }),
      user.role === Role.EMPLOYEE
        ? Promise.resolve([])
        : this.prisma.purchaseOrder.findMany({
            where: tenant,
            include: {
              vendor: { select: { id: true, displayName: true } },
              items: {
                select: {
                  quantityOrdered: true,
                  unitPriceCents: true,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
          }),
      user.role === Role.EMPLOYEE
        ? Promise.resolve([])
        : this.prisma.invoice.findMany({
            where: tenant,
            include: {
              vendor: { select: { id: true, displayName: true } },
              matchAudit: {
                select: {
                  matchStatus: true,
                  severity: true,
                  riskScore: true,
                  preventedOverbillingCents: true,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 24,
          }),
      user.role === Role.EMPLOYEE
        ? Promise.resolve([])
        : this.prisma.vendor.findMany({
            where: { ...tenant, isActive: true },
            select: {
              id: true,
              displayName: true,
              _count: { select: { pos: true, invoices: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 24,
          }),
    ]);

    const receiptsDue = canProcure
      ? (activePoRows as any[]).filter((po) =>
          po.items.some(
            (item: any) =>
              Number(item.quantityOrdered) > Number(item.quantityReceived),
          ),
        ).length
      : 0;
    const responsibilities = ROLE_RESPONSIBILITIES[user.role];

    // 100% factual tenant telemetry (no synthetic weights or mock hub splits)
    let totalQuantityOrdered = 0;
    let totalPoSpendCents = 0;
    const vendorSpendMap = new Map<
      string,
      { id: string; fullName: string; spendCents: number; orders: number }
    >();

    for (const v of allVendors as any[]) {
      vendorSpendMap.set(v.id, {
        id: v.id,
        fullName: v.displayName,
        spendCents: 0,
        orders: v._count?.pos ?? 0,
      });
    }

    for (const po of allPos as any[]) {
      let poTotal = 0;
      for (const item of po.items ?? []) {
        const qty = Number(item.quantityOrdered ?? 0);
        totalQuantityOrdered += qty;
        poTotal += Math.round(qty * Number(item.unitPriceCents ?? 0));
      }
      totalPoSpendCents += poTotal;
      const vid = po.vendor?.id;
      if (vid) {
        const existing = vendorSpendMap.get(vid) ?? {
          id: vid,
          fullName: po.vendor.displayName,
          spendCents: 0,
          orders: 0,
        };
        existing.spendCents += poTotal;
        existing.orders += 1;
        vendorSpendMap.set(vid, existing);
      }
    }

    const totalInvoiceCents = (allInvoices as any[]).reduce(
      (sum, inv) => sum + Number(inv.totalCents ?? 0),
      0,
    );
    const totalPreventedCents = (allInvoices as any[]).reduce(
      (sum, inv) => sum + Number(inv.matchAudit?.preventedOverbillingCents ?? 0),
      0,
    );
    const cleanInvoiceCount = (allInvoices as any[]).filter(
      (inv) =>
        inv.status === 'APPROVED' ||
        inv.status === 'VERIFIED' ||
        inv.matchAudit?.matchStatus === 'MATCHED',
    ).length;
    const matchCompliancePct =
      (allInvoices as any[]).length > 0
        ? Math.round((cleanInvoiceCount / (allInvoices as any[]).length) * 100)
        : 100;

    // Key Suppliers ranked strictly by real PO spend (top 3 + Others when > 3)
    const activeSpendingVendors = Array.from(vendorSpendMap.values())
      .filter((v) => v.spendCents > 0 || v.orders > 0)
      .sort((a, b) => b.spendCents - a.spendCents || b.orders - a.orders);

    const basisVendors =
      activeSpendingVendors.length > 0
        ? activeSpendingVendors
        : Array.from(vendorSpendMap.values()).slice(0, 4);

    const totalVendorMetric = basisVendors.reduce(
      (s, v) => s + (v.spendCents > 0 ? v.spendCents : Math.max(v.orders, 1)),
      0,
    );

    const topThree = basisVendors.slice(0, 3);
    const restVendors = basisVendors.slice(3);

    const keySuppliers: Array<{
      id: string;
      label: string;
      fullName: string;
      sharePct: number;
      spendCents: number;
      orders: number;
      highlight?: boolean;
    }> = topThree.map((v) => {
      const metric = v.spendCents > 0 ? v.spendCents : Math.max(v.orders, 1);
      const displayName = String(v.fullName || 'Vendor').trim();
      const shortName =
        displayName.replace(/^(PT|CV|UD)\.?\s+/i, '').split(/\s+/)[0] ||
        displayName;
      return {
        id: v.id,
        label: shortName.slice(0, 10),
        fullName: displayName,
        sharePct:
          totalVendorMetric > 0
            ? Math.max(1, Math.round((metric / totalVendorMetric) * 100))
            : 0,
        spendCents: v.spendCents,
        orders: v.orders,
      };
    });

    if (restVendors.length > 0) {
      const restSpend = restVendors.reduce((s, v) => s + v.spendCents, 0);
      const usedPct = keySuppliers.reduce((s, item) => s + item.sharePct, 0);
      keySuppliers.push({
        id: 'others',
        label: 'Others',
        fullName: `${restVendors.length} other suppliers`,
        sharePct: Math.max(1, 100 - usedPct),
        spendCents: restSpend,
        orders: restVendors.reduce((s, v) => s + v.orders, 0),
        highlight: true,
      });
    } else if (keySuppliers.length > 0) {
      keySuppliers[0].highlight = true;
    }

    // Real Budget & Category Spend rows
    const spendByCategory = (allBudgets as any[]).slice(0, 6).map((b) => {
      const allocated = Number(b.allocatedCents ?? 0);
      const committed = Number(b.committedCents ?? 0);
      const verified = Number(b.verifiedCents ?? 0);
      const spendCents = verified + committed;
      const availableCents = Math.max(0, allocated - spendCents);
      const utilizationPct = allocated
        ? Math.min(100, Math.round((spendCents / allocated) * 100))
        : 0;
      const transactions =
        (b._count?.requests ?? 0) + (b._count?.invoices ?? 0);
      return {
        id: b.id,
        category: b.name,
        department: b.department?.name ?? 'General',
        fiscalYear: b.fiscalYear,
        spendCents,
        allocatedCents: allocated,
        verifiedCents: verified,
        committedCents: committed,
        availableCents,
        transactions,
        utilizationPct,
      };
    });

    // Real individual invoices for the interactive Invoice Audit bar chart
    const invoiceBreakdown = (allInvoices as any[]).slice(0, 8).map((inv) => {
      const matchStatus =
        inv.matchAudit?.matchStatus ??
        (inv.status === 'DISCREPANCY'
          ? 'MISMATCH'
          : inv.status === 'APPROVED' || inv.status === 'VERIFIED'
            ? 'MATCHED'
            : 'PENDING');
      const flagged =
        inv.status === 'DISCREPANCY' ||
        matchStatus === 'MISMATCH' ||
        matchStatus === 'FLAGGED' ||
        matchStatus === 'PARTIAL_VARIANCE';
      const invoiceNo = String(inv.invoiceNumber ?? inv.id ?? 'INV');
      return {
        id: inv.id,
        number: invoiceNo,
        shortLabel: invoiceNo.replace(/^INV-\d{4}-/i, '#').slice(0, 10),
        vendorName: inv.vendor?.displayName ?? 'Unknown vendor',
        totalCents: Number(inv.totalCents ?? 0),
        status: inv.status,
        matchStatus,
        severity: inv.matchAudit?.severity ?? (flagged ? 'HIGH' : 'LOW'),
        riskScore: inv.matchAudit?.riskScore ?? null,
        preventedOverbillingCents: Number(
          inv.matchAudit?.preventedOverbillingCents ?? 0,
        ),
        flagged,
      };
    });

    return serializeBigInt({
      role: user.role,
      responsibilities,
      metrics: {
        pendingApprovals,
        visibleRequests,
        approvedRequests,
        openRfqs,
        quotesAwaitingAction: quotes,
        activePurchaseOrders,
        pendingPurchaseOrders,
        invoicesNeedingAttention: invoices,
        receiptsDue,
        budgetCount: budgetsCount,
        userCount,
        vendorCount,
      },
      analytics: {
        totalOrders: (allPos as any[]).length || activePurchaseOrders,
        totalQuantityOrdered: Math.round(totalQuantityOrdered),
        matchCompliancePct,
        totalPoSpendCents,
        totalInvoiceCents,
        totalPreventedCents,
        totalInvoiceCount: (allInvoices as any[]).length,
        keySuppliers,
        spendByCategory,
        invoiceBreakdown,
      },
      budgets: allBudgets.slice(0, 5),
      recentRequests,
    });
  }
}
