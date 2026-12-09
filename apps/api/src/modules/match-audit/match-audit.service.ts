import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  MatchResult,
  NotificationType,
  Role,
} from '@prisma/client';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { serializeBigInt } from '../../common/utils/bigint';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AiNarrativeService,
  buildDeterministicAuditNarrative,
} from './ai-narrative.service';
import {
  DetectedAnomaly,
  EnginePeerInvoiceInput,
  EnginePeerPoInput,
  evaluateThreeWayMatch,
  MatchEngineConfig,
  MatchEvaluationResult,
  MatchLineComparison,
} from './match-engine';

const AUDIT_VIEW_ROLES: readonly Role[] = [
  Role.FINANCE,
  Role.PROCUREMENT,
  Role.ADMIN,
  Role.MANAGER,
];

const AUDIT_RUN_ROLES: readonly Role[] = [
  Role.FINANCE,
  Role.PROCUREMENT,
  Role.ADMIN,
];

const DB_TRANSIENT_MAX_RETRIES = 2;

@Injectable()
export class MatchAuditService {
  private readonly logger = new Logger(MatchAuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly aiNarrative: AiNarrativeService,
  ) {}

  private isTransientDbDisconnect(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const code =
      'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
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

  private async withTransientDbRetry<T>(
    operation: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (error) {
        if (
          attempt >= DB_TRANSIENT_MAX_RETRIES ||
          !this.isTransientDbDisconnect(error)
        ) {
          throw error;
        }
        this.logger.warn(
          `Transient database connection error during ${operation} (attempt ${attempt + 1}/${DB_TRANSIENT_MAX_RETRIES}); reconnecting and retrying.`,
        );
        await new Promise((resolve) =>
          setTimeout(resolve, 250 * (attempt + 1)),
        );
        const maybeConnect = (this.prisma as { $connect?: () => Promise<void> })
          .$connect;
        if (typeof maybeConnect === 'function') {
          await maybeConnect.call(this.prisma).catch(() => undefined);
        }
      }
    }
  }

  private async loadTenantContext(organizationId: string) {
    const [invoices, purchaseOrders] = await this.withTransientDbRetry(
      'loadTenantContext',
      () =>
        Promise.all([
          this.prisma.invoice.findMany({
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
          this.prisma.purchaseOrder.findMany({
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

  private evaluateInvoiceRecord(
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

  private formatAuditRow(
    inv: any,
    liveEvaluation: MatchEvaluationResult,
  ) {
    const persisted = inv.matchAudit;
    const po = inv.purchaseOrder;
    const receiptNumbers = (po.receipts ?? []).map(
      (r: any) => r.receiptNumber as string,
    );

    const narrative = persisted
      ? {
          aiSummary: persisted.aiSummary,
          aiRootCause: persisted.aiRootCause,
          aiDisputeDraft: persisted.aiDisputeDraft,
          aiSource: persisted.aiSource,
        }
      : buildDeterministicAuditNarrative(liveEvaluation, {
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          invoiceTotalCents: Number(inv.totalCents),
          poNumber: po.number,
          poTotalCents: Number(po.totalCents),
          receiptNumbers,
          vendorName: inv.vendor.displayName,
          vendorLegalName: inv.vendor.legalName,
          vendorEmail: inv.vendor.email ?? null,
        });

    const lineMatrix: MatchLineComparison[] = persisted?.lineMatrixJson
      ? (persisted.lineMatrixJson as MatchLineComparison[])
      : liveEvaluation.lineMatrix;
    const anomalies: DetectedAnomaly[] = persisted?.anomaliesJson
      ? (persisted.anomaliesJson as DetectedAnomaly[])
      : liveEvaluation.anomalies;

    return {
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      invoiceStatus: inv.status,
      matchResult: inv.matchResult,
      subtotalCents: Number(inv.subtotalCents),
      taxCents: Number(inv.taxCents),
      totalCents: Number(inv.totalCents),
      vendor: {
        id: inv.vendor.id,
        displayName: inv.vendor.displayName,
        legalName: inv.vendor.legalName,
        taxId: inv.vendor.taxId,
        email: inv.vendor.email,
        isActive: inv.vendor.isActive,
        bankAccountMasked: inv.vendor.bankAccountMasked ?? null,
        bankAccountVerified: inv.vendor.bankAccountVerified ?? true,
      },
      purchaseOrder: {
        id: po.id,
        number: po.number,
        status: po.status,
        subtotalCents: Number(po.subtotalCents),
        taxCents: Number(po.taxCents),
        totalCents: Number(po.totalCents),
        issuedAt: po.issuedAt,
        approvedAt: po.approvedAt,
        createdBy: po.createdBy ?? null,
        approvedBy: po.approvedBy ?? null,
      },
      goodsReceipts: (po.receipts ?? []).map((r: any) => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        receivedAt: r.receivedAt,
        note: r.note,
        totalUnitsReceived: (r.items ?? []).reduce(
          (sum: number, item: any) => sum + Number(item.quantityReceived),
          0,
        ),
      })),
      audit: {
        id: persisted?.id ?? null,
        isPersisted: Boolean(persisted),
        riskScore: persisted?.riskScore ?? liveEvaluation.riskScore,
        severity: persisted?.severity ?? liveEvaluation.severity,
        matchStatus: persisted?.matchStatus ?? liveEvaluation.matchStatus,
        recommendedAction:
          persisted?.recommendedAction ?? liveEvaluation.recommendedAction,
        decisionAction: persisted?.decisionAction ?? null,
        decisionNote: persisted?.decisionNote ?? null,
        decidedAt: persisted?.decidedAt ?? null,
        decidedBy: persisted?.decidedBy ?? null,
        auditedAt: persisted?.auditedAt ?? inv.updatedAt,
        auditedBy: persisted?.auditedBy ?? null,
        preventedOverbillingCents: persisted
          ? Number(persisted.preventedOverbillingCents)
          : liveEvaluation.preventedOverbillingCents,
        fairPayableTotalCents: liveEvaluation.fairPayableTotalCents,
        priceToleranceWarnPct:
          persisted?.priceToleranceWarnPct ??
          liveEvaluation.priceToleranceWarnPct,
        priceToleranceCritPct:
          persisted?.priceToleranceCritPct ??
          liveEvaluation.priceToleranceCritPct,
        lineMatrix,
        anomalies,
        aiSummary: narrative.aiSummary,
        aiRootCause: narrative.aiRootCause,
        aiDisputeDraft: narrative.aiDisputeDraft,
        aiSource: narrative.aiSource,
      },
    };
  }

  async overview(user: AuthUser) {
    if (!AUDIT_VIEW_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(user.organizationId);

    const items = invoices.map((inv) => {
      const evaluation = this.evaluateInvoiceRecord(
        inv,
        peerInvoicesByVendor,
        peerPosByVendor,
      );
      return this.formatAuditRow(inv, evaluation);
    });

    const totalAuditedSpendCents = items.reduce(
      (sum, row) => sum + row.totalCents,
      0,
    );
    const auditedInvoiceCount = items.length;
    const matchedCount = items.filter(
      (row) => row.audit.matchStatus === 'MATCHED',
    ).length;
    const matchRatePct =
      auditedInvoiceCount > 0
        ? Number(((matchedCount / auditedInvoiceCount) * 100).toFixed(1))
        : 100;
    const flaggedAnomalyCount = items.filter(
      (row) => row.audit.matchStatus !== 'MATCHED',
    ).length;
    const totalAnomalyFlags = items.reduce(
      (sum, row) => sum + row.audit.anomalies.length,
      0,
    );
    const preventedOverbillingCents = items.reduce(
      (sum, row) => sum + row.audit.preventedOverbillingCents,
      0,
    );
    const highCriticalCount = items.filter(
      (row) =>
        row.audit.severity === 'HIGH' || row.audit.severity === 'CRITICAL',
    ).length;

    return serializeBigInt({
      kpis: {
        totalAuditedSpendCents,
        auditedInvoiceCount,
        matchedCount,
        matchRatePct,
        flaggedAnomalyCount,
        totalAnomalyFlags,
        preventedOverbillingCents,
        highCriticalCount,
      },
      tolerances: {
        priceWarnPct: 2,
        priceCritPct: 5,
        duplicateWindowDays: 14,
        splitPoWindowDays: 7,
        splitPoThresholdCents: 10_000_000_000,
      },
      aiEngine: this.aiNarrative.getEngineStatus(),
      items,
    });
  }

  async detail(user: AuthUser, invoiceId: string) {
    if (!AUDIT_VIEW_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(user.organizationId);
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = this.evaluateInvoiceRecord(
      inv,
      peerInvoicesByVendor,
      peerPosByVendor,
    );
    const formatted = this.formatAuditRow(inv, evaluation);

    const auditTrail = await this.prisma.auditLog.findMany({
      where: {
        organizationId: user.organizationId,
        OR: [
          { entityType: 'Invoice', entityId: inv.id },
          { entityType: 'PurchaseOrder', entityId: inv.purchaseOrderId },
        ],
      },
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    return serializeBigInt({
      ...formatted,
      auditTrail,
    });
  }

  private async persistSingleEvaluation(
    organizationId: string,
    actorId: string | null,
    inv: any,
    evaluation: MatchEvaluationResult,
    allowLiveLlm: boolean,
  ) {
    const po = inv.purchaseOrder;
    const receiptNumbers = (po.receipts ?? []).map(
      (r: any) => r.receiptNumber as string,
    );
    const narrative = await this.aiNarrative.generateNarrative(
      evaluation,
      {
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        invoiceTotalCents: Number(inv.totalCents),
        poNumber: po.number,
        poTotalCents: Number(po.totalCents),
        receiptNumbers,
        vendorName: inv.vendor.displayName,
        vendorLegalName: inv.vendor.legalName,
        vendorEmail: inv.vendor.email ?? null,
      },
      { allowLiveLlm },
    );

    const payload = {
      organizationId,
      purchaseOrderId: inv.purchaseOrderId,
      auditedById: actorId,
      riskScore: evaluation.riskScore,
      severity: evaluation.severity,
      matchStatus: evaluation.matchStatus,
      recommendedAction: evaluation.recommendedAction,
      preventedOverbillingCents: BigInt(
        Math.round(evaluation.preventedOverbillingCents),
      ),
      priceToleranceWarnPct: evaluation.priceToleranceWarnPct,
      priceToleranceCritPct: evaluation.priceToleranceCritPct,
      lineMatrixJson: evaluation.lineMatrix as any,
      anomaliesJson: evaluation.anomalies as any,
      aiSummary: narrative.aiSummary,
      aiRootCause: narrative.aiRootCause,
      aiDisputeDraft: narrative.aiDisputeDraft,
      aiSource: narrative.aiSource,
      auditedAt: new Date(),
    };

    return this.withTransientDbRetry(
      `invoiceMatchAudit.upsert(${inv.invoiceNumber})`,
      () =>
        this.prisma.invoiceMatchAudit.upsert({
          where: { invoiceId: inv.id },
          create: {
            invoiceId: inv.id,
            ...payload,
          },
          update: payload,
        }),
    );
  }

  async runSingleAudit(
    user: AuthUser,
    invoiceId: string,
    config?: MatchEngineConfig,
  ) {
    if (!AUDIT_RUN_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(user.organizationId);
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = this.evaluateInvoiceRecord(
      inv,
      peerInvoicesByVendor,
      peerPosByVendor,
      config,
    );

    const saved = await this.persistSingleEvaluation(
      user.organizationId,
      user.id,
      inv,
      evaluation,
      true,
    );

    await this.audit.record({
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'RUN_AI_3WAY_AUDIT',
      entityType: 'Invoice',
      entityId: inv.id,
      newValue: {
        riskScore: saved.riskScore,
        severity: saved.severity,
        matchStatus: saved.matchStatus,
        recommendedAction: saved.recommendedAction,
        preventedOverbillingCents: saved.preventedOverbillingCents.toString(),
        aiSource: saved.aiSource,
      },
    });

    return this.detail(user, invoiceId);
  }

  async runBatchAudit(user: AuthUser, config?: MatchEngineConfig) {
    return this.runBatchAuditWithProgress(user, config);
  }

  async runBatchAuditWithProgress(
    user: AuthUser,
    config?: MatchEngineConfig,
    onProgress?: (
      processedCount: number,
      totalCount: number,
    ) => void | Promise<void>,
  ) {
    if (!AUDIT_RUN_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(user.organizationId);

    const total = invoices.length;
    if (onProgress) {
      await onProgress(0, total);
    }

    let processedCount = 0;
    const batchConcurrency = 3;
    for (let start = 0; start < total; start += batchConcurrency) {
      const slice = invoices.slice(start, start + batchConcurrency);
      await Promise.all(
        slice.map(async (inv, offset) => {
          const idx = start + offset;
          const evaluation = this.evaluateInvoiceRecord(
            inv,
            peerInvoicesByVendor,
            peerPosByVendor,
            config,
          );
          await this.persistSingleEvaluation(
            user.organizationId,
            user.id,
            inv,
            evaluation,
            idx < 5,
          );
          processedCount += 1;
          if (onProgress) {
            await onProgress(processedCount, total);
          }
        }),
      );
    }

    await this.audit.record({
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'RUN_BATCH_AI_3WAY_AUDIT',
      entityType: 'Organization',
      entityId: user.organizationId,
      newValue: {
        auditedCount: total,
      },
    });

    return this.overview(user);
  }

  async seedAuditsForOrganization(
    organizationId: string,
    actorId: string | null,
  ) {
    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(organizationId);

    await Promise.all(
      invoices.map((inv) => {
        const evaluation = this.evaluateInvoiceRecord(
          inv,
          peerInvoicesByVendor,
          peerPosByVendor,
        );
        return this.persistSingleEvaluation(
          organizationId,
          actorId,
          inv,
          evaluation,
          false,
        );
      }),
    );
  }

  async executeAction(
    user: AuthUser,
    invoiceId: string,
    body: { action: 'APPROVE' | 'HOLD' | 'DISPUTE'; note?: string },
  ) {
    if (user.role !== Role.FINANCE && user.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Only Finance Controllers and Administrators can execute 3-way match decisions',
      );
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await this.loadTenantContext(user.organizationId);
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = this.evaluateInvoiceRecord(
      inv,
      peerInvoicesByVendor,
      peerPosByVendor,
    );
    const savedAudit = await this.persistSingleEvaluation(
      user.organizationId,
      user.id,
      inv,
      evaluation,
      false,
    );

    const cleanNote = body.note?.trim() || undefined;
    const now = new Date();

    if (body.action === 'APPROVE') {
      if (inv.status === InvoiceStatus.REJECTED) {
        throw new BadRequestException(
          'Rejected invoices cannot be approved without resubmission',
        );
      }
      if (evaluation.matchStatus === 'MISMATCH' && !cleanNote) {
        throw new BadRequestException(
          'Critical 3-way mismatch requires a Finance override note before approval, or choose Hold / Dispute Vendor',
        );
      }

      const previousStatus = inv.status;
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.invoice.findFirst({
          where: { id: invoiceId, organizationId: user.organizationId },
        });
        if (!current) throw new NotFoundException('Invoice not found');

        if (current.status !== InvoiceStatus.APPROVED && current.budgetId) {
          await tx.$queryRaw`SELECT id FROM "Budget" WHERE id = ${current.budgetId} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
          const budget = await tx.budget.findUniqueOrThrow({
            where: { id: current.budgetId },
          });
          if (Number(budget.committedCents) < Number(current.totalCents)) {
            throw new BadRequestException(
              'Budget commitment is smaller than invoice amount',
            );
          }
          await tx.budget.update({
            where: { id: current.budgetId },
            data: {
              committedCents: { decrement: current.totalCents },
              verifiedCents: { increment: current.totalCents },
            },
          });
        }

        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            status: InvoiceStatus.APPROVED,
            matchResult:
              evaluation.matchStatus === 'MATCHED'
                ? MatchResult.MATCH
                : MatchResult.MINOR_VARIANCE,
            verifiedAt: current.verifiedAt ?? now,
            approvedAt: current.approvedAt ?? now,
            matchingNotes: cleanNote ?? savedAudit.aiSummary,
          },
        });

        const po = await tx.purchaseOrder.findUnique({
          where: { id: current.purchaseOrderId },
        });
        if (po?.status === 'FULLY_RECEIVED') {
          await tx.purchaseOrder.update({
            where: { id: po.id },
            data: { status: 'CLOSED', closedAt: now },
          });
        }

        await tx.invoiceMatchAudit.update({
          where: { invoiceId },
          data: {
            decisionAction: 'APPROVED',
            decisionNote:
              cleanNote ?? 'Verified 3-way match approved for disbursement.',
            decidedById: user.id,
            decidedAt: now,
          },
        });
      });

      await this.audit.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'AUDIT_APPROVE_INVOICE',
        entityType: 'Invoice',
        entityId: invoiceId,
        oldValue: { status: previousStatus },
        newValue: {
          status: InvoiceStatus.APPROVED,
          decisionAction: 'APPROVED',
          riskScore: evaluation.riskScore,
          note: cleanNote,
        },
      });
    } else if (body.action === 'HOLD') {
      if (
        inv.status === InvoiceStatus.APPROVED ||
        inv.status === InvoiceStatus.REJECTED
      ) {
        throw new BadRequestException(
          `Invoice in ${inv.status} state cannot be placed on hold`,
        );
      }

      const previousStatus = inv.status;
      const holdReason =
        cleanNote ??
        'Placed on compliance hold pending 3-way variance & documentation review.';

      await this.prisma.$transaction([
        this.prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            status: InvoiceStatus.MATCHING,
            matchingNotes: holdReason,
          },
        }),
        this.prisma.invoiceMatchAudit.update({
          where: { invoiceId },
          data: {
            decisionAction: 'HELD_FOR_REVIEW',
            decisionNote: holdReason,
            decidedById: user.id,
            decidedAt: now,
          },
        }),
      ]);

      await this.audit.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'AUDIT_HOLD_INVOICE',
        entityType: 'Invoice',
        entityId: invoiceId,
        oldValue: { status: previousStatus },
        newValue: {
          status: InvoiceStatus.MATCHING,
          decisionAction: 'HELD_FOR_REVIEW',
          note: holdReason,
        },
      });
    } else if (body.action === 'DISPUTE') {
      if (inv.status === InvoiceStatus.APPROVED) {
        throw new BadRequestException(
          'Approved invoices cannot be disputed without reversal',
        );
      }

      const previousStatus = inv.status;
      const disputeNote = cleanNote ?? savedAudit.aiDisputeDraft;

      await this.prisma.$transaction([
        this.prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            status: InvoiceStatus.DISCREPANCY,
            matchResult: MatchResult.DISCREPANCY,
            matchingNotes: disputeNote,
          },
        }),
        this.prisma.invoiceMatchAudit.update({
          where: { invoiceId },
          data: {
            decisionAction: 'DISPUTED',
            decisionNote:
              cleanNote ??
              'Flagged discrepancy & generated formal vendor dispute notice.',
            decidedById: user.id,
            decidedAt: now,
          },
        }),
      ]);

      await this.notifications.notify({
        organizationId: user.organizationId,
        userId: inv.createdById,
        type: NotificationType.INVOICE_DISCREPANCY,
        title: `3-Way Match Dispute: ${inv.invoiceNumber}`,
        body: `${inv.vendor.displayName} invoice ${inv.invoiceNumber} flagged (Risk ${evaluation.riskScore}/100).`,
      });

      await this.audit.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'AUDIT_DISPUTE_INVOICE',
        entityType: 'Invoice',
        entityId: invoiceId,
        oldValue: { status: previousStatus },
        newValue: {
          status: InvoiceStatus.DISCREPANCY,
          decisionAction: 'DISPUTED',
          riskScore: evaluation.riskScore,
          preventedOverbillingCents: evaluation.preventedOverbillingCents,
        },
      });
    }

    return this.detail(user, invoiceId);
  }
}
