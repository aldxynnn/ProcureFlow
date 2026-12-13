import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { serializeBigInt } from '../../common/utils/bigint';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AiNarrativeService } from './ai-narrative.service';
import {
  evaluateInvoiceWithEngine,
  loadTenantMatchContext,
  withTransientDbRetry,
} from './match-audit-db.helper';
import {
  executeMatchAuditDecision,
  MatchDecisionAction,
} from './match-audit-decision.helper';
import {
  computeMatchAuditKpis,
  DEFAULT_MATCH_AUDIT_TOLERANCES,
  formatMatchAuditRow,
} from './match-audit-presenter';
import { MatchEngineConfig, MatchEvaluationResult } from './match-engine';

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

@Injectable()
export class MatchAuditService {
  private readonly logger = new Logger(MatchAuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly aiNarrative: AiNarrativeService,
  ) {}

  async overview(user: AuthUser) {
    if (!AUDIT_VIEW_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await loadTenantMatchContext(
        this.prisma,
        this.logger,
        user.organizationId,
      );

    const items = invoices.map((inv) => {
      const evaluation = evaluateInvoiceWithEngine(
        inv,
        peerInvoicesByVendor,
        peerPosByVendor,
      );
      return formatMatchAuditRow(inv, evaluation);
    });

    return serializeBigInt({
      kpis: computeMatchAuditKpis(items),
      tolerances: { ...DEFAULT_MATCH_AUDIT_TOLERANCES },
      aiEngine: this.aiNarrative.getEngineStatus(),
      items,
    });
  }

  async detail(user: AuthUser, invoiceId: string) {
    if (!AUDIT_VIEW_ROLES.includes(user.role)) {
      throw new ForbiddenException();
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await loadTenantMatchContext(
        this.prisma,
        this.logger,
        user.organizationId,
      );
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = evaluateInvoiceWithEngine(
      inv,
      peerInvoicesByVendor,
      peerPosByVendor,
    );
    const formatted = formatMatchAuditRow(inv, evaluation);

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

    return withTransientDbRetry(
      this.prisma,
      this.logger,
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
      await loadTenantMatchContext(
        this.prisma,
        this.logger,
        user.organizationId,
      );
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = evaluateInvoiceWithEngine(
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
      await loadTenantMatchContext(
        this.prisma,
        this.logger,
        user.organizationId,
      );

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
          const evaluation = evaluateInvoiceWithEngine(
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
      await loadTenantMatchContext(this.prisma, this.logger, organizationId);

    await Promise.all(
      invoices.map((inv) => {
        const evaluation = evaluateInvoiceWithEngine(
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
    body: { action: MatchDecisionAction; note?: string },
  ) {
    if (user.role !== Role.FINANCE && user.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Only Finance Controllers and Administrators can execute 3-way match decisions',
      );
    }

    const { invoices, peerInvoicesByVendor, peerPosByVendor } =
      await loadTenantMatchContext(
        this.prisma,
        this.logger,
        user.organizationId,
      );
    const inv = invoices.find((candidate) => candidate.id === invoiceId);
    if (!inv) throw new NotFoundException('Invoice not found in workspace');

    const evaluation = evaluateInvoiceWithEngine(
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

    await executeMatchAuditDecision(
      {
        prisma: this.prisma,
        audit: this.audit,
        notifications: this.notifications,
        user,
        invoiceId,
        inv,
        evaluation,
        savedAudit,
        cleanNote: body.note?.trim() || undefined,
      },
      body.action,
    );

    return this.detail(user, invoiceId);
  }
}
