import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  InvoiceStatus,
  MatchResult,
  NotificationType,
} from '@prisma/client';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MatchEvaluationResult } from './match-engine';

export type MatchDecisionAction = 'APPROVE' | 'HOLD' | 'DISPUTE';

export interface MatchDecisionContext {
  prisma: PrismaService;
  audit: AuditService;
  notifications: NotificationsService;
  user: AuthUser;
  invoiceId: string;
  inv: any;
  evaluation: MatchEvaluationResult;
  savedAudit: { aiSummary: string; aiDisputeDraft: string };
  cleanNote?: string;
}

export async function executeMatchAuditDecision(
  ctx: MatchDecisionContext,
  action: MatchDecisionAction,
): Promise<void> {
  if (action === 'APPROVE') {
    await approveInvoiceDecision(ctx);
  } else if (action === 'HOLD') {
    await holdInvoiceDecision(ctx);
  } else if (action === 'DISPUTE') {
    await disputeInvoiceDecision(ctx);
  }
}

async function approveInvoiceDecision(ctx: MatchDecisionContext) {
  const { prisma, audit, user, invoiceId, inv, evaluation, savedAudit, cleanNote } =
    ctx;
  const now = new Date();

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
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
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

  await audit.record({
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
}

async function holdInvoiceDecision(ctx: MatchDecisionContext) {
  const { prisma, audit, user, invoiceId, inv, cleanNote } = ctx;
  const now = new Date();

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

  await prisma.$transaction([
    prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: InvoiceStatus.MATCHING,
        matchingNotes: holdReason,
      },
    }),
    prisma.invoiceMatchAudit.update({
      where: { invoiceId },
      data: {
        decisionAction: 'HELD_FOR_REVIEW',
        decisionNote: holdReason,
        decidedById: user.id,
        decidedAt: now,
      },
    }),
  ]);

  await audit.record({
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
}

async function disputeInvoiceDecision(ctx: MatchDecisionContext) {
  const {
    prisma,
    audit,
    notifications,
    user,
    invoiceId,
    inv,
    evaluation,
    savedAudit,
    cleanNote,
  } = ctx;
  const now = new Date();

  if (inv.status === InvoiceStatus.APPROVED) {
    throw new BadRequestException(
      'Approved invoices cannot be disputed without reversal',
    );
  }

  const previousStatus = inv.status;
  const disputeNote = cleanNote ?? savedAudit.aiDisputeDraft;

  await prisma.$transaction([
    prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: InvoiceStatus.DISCREPANCY,
        matchResult: MatchResult.DISCREPANCY,
        matchingNotes: disputeNote,
      },
    }),
    prisma.invoiceMatchAudit.update({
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

  await notifications.notify({
    organizationId: user.organizationId,
    userId: inv.createdById,
    type: NotificationType.INVOICE_DISCREPANCY,
    title: `3-Way Match Dispute: ${inv.invoiceNumber}`,
    body: `${inv.vendor.displayName} invoice ${inv.invoiceNumber} flagged (Risk ${evaluation.riskScore}/100).`,
  });

  await audit.record({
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
