import { buildDeterministicAuditNarrative } from './ai-narrative.service';
import {
  DetectedAnomaly,
  MatchEvaluationResult,
  MatchLineComparison,
} from './match-engine';

export const DEFAULT_MATCH_AUDIT_TOLERANCES = {
  priceWarnPct: 2,
  priceCritPct: 5,
  duplicateWindowDays: 14,
  splitPoWindowDays: 7,
  splitPoThresholdCents: 10_000_000_000,
} as const;

export function formatMatchAuditRow(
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

export interface AuditKpiRow {
  totalCents: number;
  audit: {
    matchStatus: string;
    severity: string;
    preventedOverbillingCents: number;
    anomalies: unknown[];
  };
}

export function computeMatchAuditKpis(items: AuditKpiRow[]) {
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

  return {
    totalAuditedSpendCents,
    auditedInvoiceCount,
    matchedCount,
    matchRatePct,
    flaggedAnomalyCount,
    totalAnomalyFlags,
    preventedOverbillingCents,
    highCriticalCount,
  };
}
