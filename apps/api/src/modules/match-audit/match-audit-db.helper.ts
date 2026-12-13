import { Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import {
  EnginePeerInvoiceInput,
  EnginePeerPoInput,
  evaluateThreeWayMatch,
  MatchEngineConfig,
  MatchEvaluationResult,
} from './match-engine';

const DB_TRANSIENT_MAX_RETRIES = 2;

export function isTransientDbDisconnect(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code =
    'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  if (
    code === 'P1017' ||
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P2024'
  ) {
    return true;
  }
  const message =
    error instanceof Error
      ? error.message
      : String((error as { message?: unknown }).message ?? '');
  return /server has closed the connection|connection reset|econnreset|broken pipe|can't reach database server|timed out fetching a new connection|socket hang up/i.test(
    message,
  );
}

export async function withTransientDbRetry<T>(
  prisma: PrismaService,
  logger: Logger,
  operation: string,
  fn: () => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (
        attempt >= DB_TRANSIENT_MAX_RETRIES ||
        !isTransientDbDisconnect(error)
      ) {
        throw error;
      }
      logger.warn(
        `Transient database connection error during ${operation} (attempt ${attempt + 1}/${DB_TRANSIENT_MAX_RETRIES}); reconnecting and retrying.`,
      );
      await new Promise((resolve) =>
        setTimeout(resolve, 250 * (attempt + 1)),
      );
      const maybeConnect = (prisma as { $connect?: () => Promise<void> })
        .$connect;
      if (typeof maybeConnect === 'function') {
        await maybeConnect.call(prisma).catch(() => undefined);
      }
    }
  }
}

export async function loadTenantMatchContext(
  prisma: PrismaService,
  logger: Logger,
  organizationId: string,
) {
  const [invoices, purchaseOrders] = await withTransientDbRetry(
    prisma,
    logger,
    'loadTenantContext',
    () =>
      Promise.all([
        prisma.invoice.findMany({
          where: { organizationId },
          include: {
            vendor: true,
            items: true,
            matchAudit: {
              include: {
                auditedBy: { select: { id: true, name: true, role: true } },
                decidedBy: { select: { id: true, name: true, role: true } },
              },
            },
            purchaseOrder: {
              include: {
                items: true,
                receipts: {
                  include: { items: true },
                  orderBy: { receivedAt: 'asc' },
                },
                createdBy: { select: { id: true, name: true, role: true } },
                approvedBy: { select: { id: true, name: true, role: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 150,
        }),
        prisma.purchaseOrder.findMany({
          where: { organizationId },
          select: {
            id: true,
            vendorId: true,
            number: true,
            totalCents: true,
            createdAt: true,
            issuedAt: true,
            status: true,
          },
        }),
      ]),
  );

  const peerInvoicesByVendor = new Map<string, EnginePeerInvoiceInput[]>();
  for (const inv of invoices) {
    const list = peerInvoicesByVendor.get(inv.vendorId) ?? [];
    list.push({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      status: inv.status,
      totalCents: Number(inv.totalCents),
      purchaseOrderId: inv.purchaseOrderId,
      items: inv.items.map((it) => ({
        purchaseOrderItemId: it.purchaseOrderItemId,
        quantityInvoiced: Number(it.quantityInvoiced),
      })),
    });
    peerInvoicesByVendor.set(inv.vendorId, list);
  }

  const peerPosByVendor = new Map<string, EnginePeerPoInput[]>();
  for (const po of purchaseOrders) {
    const list = peerPosByVendor.get(po.vendorId) ?? [];
    list.push({
      id: po.id,
      number: po.number,
      totalCents: Number(po.totalCents),
      createdAt: po.createdAt,
      issuedAt: po.issuedAt,
      status: po.status,
    });
    peerPosByVendor.set(po.vendorId, list);
  }

  return { invoices, peerInvoicesByVendor, peerPosByVendor };
}

export function evaluateInvoiceWithEngine(
  inv: any,
  peerInvoicesByVendor: Map<string, EnginePeerInvoiceInput[]>,
  peerPosByVendor: Map<string, EnginePeerPoInput[]>,
  config?: MatchEngineConfig,
): MatchEvaluationResult {
  const po = inv.purchaseOrder;
  const vendor = inv.vendor;
  return evaluateThreeWayMatch({
    invoice: {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      createdAt: inv.createdAt,
      submittedAt: inv.submittedAt,
      status: inv.status,
      subtotalCents: Number(inv.subtotalCents),
      taxCents: Number(inv.taxCents),
      totalCents: Number(inv.totalCents),
      createdById: inv.createdById,
      items: inv.items.map((item: any) => ({
        id: item.id,
        purchaseOrderItemId: item.purchaseOrderItemId,
        description: item.description,
        unit: item.unit,
        quantityInvoiced: Number(item.quantityInvoiced),
        unitPriceCents: Number(item.unitPriceCents),
      })),
    },
    purchaseOrder: {
      id: po.id,
      number: po.number,
      status: po.status,
      subtotalCents: Number(po.subtotalCents),
      taxCents: Number(po.taxCents),
      totalCents: Number(po.totalCents),
      createdAt: po.createdAt,
      issuedAt: po.issuedAt,
      approvedAt: po.approvedAt,
      createdById: po.createdById,
      approvedById: po.approvedById,
      items: po.items.map((pi: any) => ({
        id: pi.id,
        description: pi.description,
        unit: pi.unit,
        quantityOrdered: Number(pi.quantityOrdered),
        quantityReceived: Number(pi.quantityReceived),
        unitPriceCents: Number(pi.unitPriceCents),
      })),
      receipts: po.receipts.map((gr: any) => ({
        id: gr.id,
        receiptNumber: gr.receiptNumber,
        receivedAt: gr.receivedAt,
        items: gr.items.map((ri: any) => ({
          purchaseOrderItemId: ri.purchaseOrderItemId,
          quantityReceived: Number(ri.quantityReceived),
        })),
      })),
    },
    vendor: {
      id: vendor.id,
      legalName: vendor.legalName,
      displayName: vendor.displayName,
      taxId: vendor.taxId ?? null,
      email: vendor.email ?? null,
      isActive: vendor.isActive,
      bankAccountMasked: vendor.bankAccountMasked ?? null,
      bankAccountVerified: vendor.bankAccountVerified ?? true,
    },
    peerVendorInvoices: peerInvoicesByVendor.get(inv.vendorId) ?? [],
    peerVendorPurchaseOrders: peerPosByVendor.get(inv.vendorId) ?? [],
    config,
  });
}
