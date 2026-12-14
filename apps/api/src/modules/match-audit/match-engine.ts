import {
  AuditRecommendedAction,
  AuditSeverity,
  ThreeWayMatchStatus,
} from '@prisma/client';
import {
  checkGrnOverDelivery,
  computeMatchVerdict,
  evaluateDuplicateBilling,
  evaluateLineItemsAndPricing,
  evaluateSplitPos,
  evaluateTaxAndTotals,
  evaluateVendorAndGovernance,
  formatIdrFromCents,
} from './match-engine.rules';

export { formatIdrFromCents };

export type AnomalyCategory =
  | 'QUANTITY'
  | 'PRICE'
  | 'TAX_TOTAL'
  | 'DUPLICATE'
  | 'SPLIT_PO'
  | 'VENDOR_COMPLIANCE'
  | 'GOVERNANCE';

export interface MatchLineComparison {
  invoiceItemId: string;
  poItemId: string | null;
  description: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  previouslyInvoicedQty: number;
  invoicedQty: number;
  qtyDeltaVsReceived: number;
  qtyDeltaVsOrdered: number;
  poUnitPriceCents: number;
  invoiceUnitPriceCents: number;
  unitPriceDeltaCents: number;
  unitPriceVariancePct: number;
  poLineSubtotalCents: number;
  grnLineSubtotalCents: number;
  invoiceLineSubtotalCents: number;
  fairPayableLineCents: number;
  overbillingCents: number;
  lineStatus: 'MATCHED' | 'WARNING' | 'CRITICAL';
  flags: string[];
}

export interface DetectedAnomaly {
  code: string;
  category: AnomalyCategory;
  severity: AuditSeverity;
  weight: number;
  title: string;
  detail: string;
  financialImpactCents: number;
}

export interface MatchEngineConfig {
  priceWarnTolerancePct?: number;
  priceCritTolerancePct?: number;
  duplicateWindowDays?: number;
  splitPoWindowDays?: number;
  splitPoThresholdCents?: number;
  vendorComplianceMaterialityCents?: number;
}

export interface EnginePoItemInput {
  id: string;
  description: string;
  unit: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitPriceCents: number;
}

export interface EngineReceiptInput {
  id: string;
  receiptNumber: string;
  receivedAt: Date;
  items: Array<{
    purchaseOrderItemId: string;
    quantityReceived: number;
  }>;
}

export interface EngineInvoiceItemInput {
  id: string;
  purchaseOrderItemId: string | null;
  description: string;
  unit: string;
  quantityInvoiced: number;
  unitPriceCents: number;
}

export interface EnginePeerInvoiceInput {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  status: string;
  totalCents: number;
  purchaseOrderId: string;
  items: Array<{
    purchaseOrderItemId: string | null;
    quantityInvoiced: number;
  }>;
}

export interface EnginePeerPoInput {
  id: string;
  number: string;
  totalCents: number;
  createdAt: Date;
  issuedAt: Date | null;
  status: string;
}

export interface MatchEngineInput {
  invoice: {
    id: string;
    invoiceNumber: string;
    invoiceDate: Date;
    createdAt: Date;
    submittedAt: Date | null;
    status: string;
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
    createdById: string;
    items: EngineInvoiceItemInput[];
  };
  purchaseOrder: {
    id: string;
    number: string;
    status: string;
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
    createdAt: Date;
    issuedAt: Date | null;
    approvedAt: Date | null;
    createdById: string;
    approvedById: string | null;
    items: EnginePoItemInput[];
    receipts: EngineReceiptInput[];
  };
  vendor: {
    id: string;
    legalName: string;
    displayName: string;
    taxId: string | null;
    email: string | null;
    isActive: boolean;
    bankAccountMasked?: string | null;
    bankAccountVerified?: boolean;
  };
  peerVendorInvoices: EnginePeerInvoiceInput[];
  peerVendorPurchaseOrders: EnginePeerPoInput[];
  config?: MatchEngineConfig;
}

export interface MatchEvaluationResult {
  riskScore: number;
  severity: AuditSeverity;
  matchStatus: ThreeWayMatchStatus;
  recommendedAction: AuditRecommendedAction;
  preventedOverbillingCents: number;
  fairPayableTotalCents: number;
  priceToleranceWarnPct: number;
  priceToleranceCritPct: number;
  lineMatrix: MatchLineComparison[];
  anomalies: DetectedAnomaly[];
}

export function evaluateThreeWayMatch(
  input: MatchEngineInput,
): MatchEvaluationResult {
  const warnPct = input.config?.priceWarnTolerancePct ?? 2;
  const critPct = input.config?.priceCritTolerancePct ?? 5;
  const dupWindowDays = input.config?.duplicateWindowDays ?? 14;
  const splitWindowDays = input.config?.splitPoWindowDays ?? 7;
  const splitThresholdCents =
    input.config?.splitPoThresholdCents ?? 10_000_000_000; // Rp 100.000.000
  const materialityCents =
    input.config?.vendorComplianceMaterialityCents ?? 5_000_000_000; // Rp 50.000.000

  const { invoice, purchaseOrder: po, vendor } = input;
  const anomalies: DetectedAnomaly[] = [];
  const lineMatrix: MatchLineComparison[] = [];

  const grnQtyByPoItem = new Map<string, number>();
  for (const receipt of po.receipts) {
    for (const rLine of receipt.items) {
      grnQtyByPoItem.set(
        rLine.purchaseOrderItemId,
        (grnQtyByPoItem.get(rLine.purchaseOrderItemId) ?? 0) +
          Number(rLine.quantityReceived),
      );
    }
  }

  const priorInvoicedByPoItem = new Map<string, number>();
  for (const peer of input.peerVendorInvoices) {
    if (
      peer.id !== invoice.id &&
      peer.purchaseOrderId === po.id &&
      ['VERIFIED', 'APPROVED'].includes(peer.status)
    ) {
      for (const item of peer.items) {
        if (item.purchaseOrderItemId) {
          priorInvoicedByPoItem.set(
            item.purchaseOrderItemId,
            (priorInvoicedByPoItem.get(item.purchaseOrderItemId) ?? 0) +
              Number(item.quantityInvoiced),
          );
        }
      }
    }
  }

  const poItemsById = new Map(po.items.map((item) => [item.id, item]));
  const hasGrnOverDelivery = checkGrnOverDelivery(po, grnQtyByPoItem, anomalies);

  const lineSummary = evaluateLineItemsAndPricing({
    invoice,
    po,
    poItemsById,
    grnQtyByPoItem,
    priorInvoicedByPoItem,
    warnPct,
    critPct,
    anomalies,
    lineMatrix,
  });

  const taxSummary = evaluateTaxAndTotals({
    invoice,
    po,
    computedLinesSubtotalCents: lineSummary.computedLinesSubtotalCents,
    fairPayableSubtotalCents: lineSummary.fairPayableSubtotalCents,
    totalLineOverbillingCents: lineSummary.totalLineOverbillingCents,
    anomalies,
  });

  const isDuplicateInvoice = evaluateDuplicateBilling({
    invoice,
    vendor,
    peerVendorInvoices: input.peerVendorInvoices,
    invoiceTotalCents: taxSummary.invoiceTotalCents,
    dupWindowDays,
    anomalies,
  });

  const hasSplitPo = evaluateSplitPos({
    po,
    vendor,
    peerVendorPurchaseOrders: input.peerVendorPurchaseOrders,
    splitWindowDays,
    splitThresholdCents,
    anomalies,
  });

  const hasVendorOrGovAnomaly = evaluateVendorAndGovernance({
    invoice,
    po,
    vendor,
    invoiceTotalCents: taxSummary.invoiceTotalCents,
    materialityCents,
    anomalies,
  });

  const preventedOverbillingCents = isDuplicateInvoice
    ? taxSummary.invoiceTotalCents
    : taxSummary.preventedOverbillingCents;

  const verdict = computeMatchVerdict({
    anomalies,
    isDuplicateInvoice,
    hasControlAnomaly:
      hasGrnOverDelivery ||
      isDuplicateInvoice ||
      hasSplitPo ||
      hasVendorOrGovAnomaly,
    hasHardLineMismatch:
      lineSummary.hasHardLineMismatch || taxSummary.hasHardLineMismatch,
    hasMinorVariance: lineSummary.hasMinorVariance,
    preventedOverbillingCents,
  });

  return {
    ...verdict,
    preventedOverbillingCents,
    fairPayableTotalCents: taxSummary.fairPayableTotalCents,
    priceToleranceWarnPct: warnPct,
    priceToleranceCritPct: critPct,
    lineMatrix,
    anomalies,
  };
}
