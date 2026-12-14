import {
  AuditRecommendedAction,
  AuditSeverity,
  ThreeWayMatchStatus,
} from '@prisma/client';
import type {
  DetectedAnomaly,
  EnginePoItemInput,
  MatchEngineInput,
  MatchLineComparison,
} from './match-engine';

export function formatIdrFromCents(cents: number): string {
  const value = Math.round(cents) / 100;
  return `Rp ${new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0)}`;
}

function normalizeInvoiceCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[-_/\s]+(?:dup|copy|rev\d*|v\d+|a|b)$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function isWeekendUtc(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function checkGrnOverDelivery(
  po: MatchEngineInput['purchaseOrder'],
  grnQtyByPoItem: Map<string, number>,
  anomalies: DetectedAnomaly[],
): boolean {
  let hasControlAnomaly = false;
  for (const poItem of po.items) {
    const receivedQty =
      po.receipts.length > 0
        ? (grnQtyByPoItem.get(poItem.id) ?? 0)
        : Number(poItem.quantityReceived);
    const orderedQty = Number(poItem.quantityOrdered);
    if (receivedQty > orderedQty + 1e-6) {
      hasControlAnomaly = true;
      anomalies.push({
        code: 'GRN_EXCEEDS_PO',
        category: 'QUANTITY',
        severity: AuditSeverity.MEDIUM,
        weight: 22,
        title: `Over-delivery recorded on "${poItem.description}"`,
        detail: `Goods receipt quantity (${receivedQty} ${poItem.unit}) exceeds authorized PO quantity (${orderedQty} ${poItem.unit}) on ${po.number}.`,
        financialImpactCents: 0,
      });
    }
  }
  return hasControlAnomaly;
}

export function evaluateLineItemsAndPricing(params: {
  invoice: MatchEngineInput['invoice'];
  po: MatchEngineInput['purchaseOrder'];
  poItemsById: Map<string, EnginePoItemInput>;
  grnQtyByPoItem: Map<string, number>;
  priorInvoicedByPoItem: Map<string, number>;
  warnPct: number;
  critPct: number;
  anomalies: DetectedAnomaly[];
  lineMatrix: MatchLineComparison[];
}) {
  const {
    invoice,
    po,
    poItemsById,
    grnQtyByPoItem,
    priorInvoicedByPoItem,
    warnPct,
    critPct,
    anomalies,
    lineMatrix,
  } = params;

  let computedLinesSubtotalCents = 0;
  let fairPayableSubtotalCents = 0;
  let totalLineOverbillingCents = 0;
  let hasHardLineMismatch = false;
  let hasMinorVariance = false;

  for (const invLine of invoice.items) {
    const poItem = invLine.purchaseOrderItemId
      ? (poItemsById.get(invLine.purchaseOrderItemId) ?? null)
      : null;

    const invoicedQty = Number(invLine.quantityInvoiced);
    const invoiceUnitPriceCents = Math.round(Number(invLine.unitPriceCents));
    const invoiceLineSubtotalCents = Math.round(
      invoicedQty * invoiceUnitPriceCents,
    );
    computedLinesSubtotalCents += invoiceLineSubtotalCents;

    if (!poItem) {
      hasHardLineMismatch = true;
      totalLineOverbillingCents += invoiceLineSubtotalCents;
      lineMatrix.push({
        invoiceItemId: invLine.id,
        poItemId: null,
        description: invLine.description,
        unit: invLine.unit,
        orderedQty: 0,
        receivedQty: 0,
        previouslyInvoicedQty: 0,
        invoicedQty,
        qtyDeltaVsReceived: invoicedQty,
        qtyDeltaVsOrdered: invoicedQty,
        poUnitPriceCents: 0,
        invoiceUnitPriceCents,
        unitPriceDeltaCents: invoiceUnitPriceCents,
        unitPriceVariancePct: 100,
        poLineSubtotalCents: 0,
        grnLineSubtotalCents: 0,
        invoiceLineSubtotalCents,
        fairPayableLineCents: 0,
        overbillingCents: invoiceLineSubtotalCents,
        lineStatus: 'CRITICAL',
        flags: ['UNMAPPED_PO_LINE'],
      });
      anomalies.push({
        code: 'UNMAPPED_PO_LINE',
        category: 'QUANTITY',
        severity: AuditSeverity.CRITICAL,
        weight: 50,
        title: `Unmapped invoice line "${invLine.description}"`,
        detail: `Line item is not linked to any authorized line on ${po.number}. Full line value (${formatIdrFromCents(invoiceLineSubtotalCents)}) is unauthorized.`,
        financialImpactCents: invoiceLineSubtotalCents,
      });
      continue;
    }

    const orderedQty = Number(poItem.quantityOrdered);
    const receivedQty =
      po.receipts.length > 0
        ? (grnQtyByPoItem.get(poItem.id) ?? 0)
        : Number(poItem.quantityReceived);
    const previouslyInvoicedQty = priorInvoicedByPoItem.get(poItem.id) ?? 0;
    const poUnitPriceCents = Math.round(Number(poItem.unitPriceCents));

    const cumulativeInvoicedQty = invoicedQty + previouslyInvoicedQty;
    const qtyDeltaVsReceived = Number(
      (cumulativeInvoicedQty - receivedQty).toFixed(4),
    );
    const qtyDeltaVsOrdered = Number(
      (cumulativeInvoicedQty - orderedQty).toFixed(4),
    );

    const unitPriceDeltaCents = invoiceUnitPriceCents - poUnitPriceCents;
    const unitPriceVariancePct =
      poUnitPriceCents > 0
        ? Number(((unitPriceDeltaCents / poUnitPriceCents) * 100).toFixed(2))
        : invoiceUnitPriceCents > 0
          ? 100
          : 0;

    const poLineSubtotalCents = Math.round(orderedQty * poUnitPriceCents);
    const grnLineSubtotalCents = Math.round(receivedQty * poUnitPriceCents);
    const payableQty = Math.max(
      0,
      Math.min(
        invoicedQty,
        Math.max(0, receivedQty - previouslyInvoicedQty),
        Math.max(0, orderedQty - previouslyInvoicedQty),
      ),
    );
    const fairPayableLineCents = Math.round(payableQty * poUnitPriceCents);
    fairPayableSubtotalCents += fairPayableLineCents;

    const overbillingCents = Math.max(
      0,
      invoiceLineSubtotalCents - fairPayableLineCents,
    );
    totalLineOverbillingCents += overbillingCents;

    const lineFlags: string[] = [];
    let lineStatus: 'MATCHED' | 'WARNING' | 'CRITICAL' = 'MATCHED';

    if (qtyDeltaVsReceived > 1e-6) {
      hasHardLineMismatch = true;
      lineStatus = 'CRITICAL';
      lineFlags.push('QTY_EXCEEDS_GRN');
      const unreceivedBilledQty = Number(qtyDeltaVsReceived.toFixed(4));
      anomalies.push({
        code: 'QTY_EXCEEDS_GRN',
        category: 'QUANTITY',
        severity: AuditSeverity.CRITICAL,
        weight: 44,
        title: `Billed quantity exceeds received goods on "${poItem.description}"`,
        detail: `Invoice bills ${invoicedQty} ${poItem.unit}${previouslyInvoicedQty > 0 ? ` (+${previouslyInvoicedQty} previously billed)` : ''}, whereas GRN verified only ${receivedQty} of ${orderedQty} ${poItem.unit} received (+${unreceivedBilledQty} ${poItem.unit} unreceived over-billing).`,
        financialImpactCents: Math.round(
          unreceivedBilledQty * invoiceUnitPriceCents,
        ),
      });
    }

    if (qtyDeltaVsOrdered > 1e-6) {
      hasHardLineMismatch = true;
      lineStatus = 'CRITICAL';
      lineFlags.push('QTY_EXCEEDS_PO');
      const excessOrderedQty = Number(qtyDeltaVsOrdered.toFixed(4));
      anomalies.push({
        code: 'QTY_EXCEEDS_PO',
        category: 'QUANTITY',
        severity: AuditSeverity.CRITICAL,
        weight: 38,
        title: `Billed quantity exceeds PO authorization on "${poItem.description}"`,
        detail: `Cumulative invoiced quantity (${cumulativeInvoicedQty} ${poItem.unit}) exceeds contracted PO quantity (${orderedQty} ${poItem.unit}) by +${excessOrderedQty} ${poItem.unit}.`,
        financialImpactCents: Math.round(
          excessOrderedQty * invoiceUnitPriceCents,
        ),
      });
    }

    if (unitPriceVariancePct > critPct) {
      hasHardLineMismatch = true;
      lineStatus = 'CRITICAL';
      lineFlags.push('UNIT_PRICE_CRITICAL');
      const priceImpactCents = Math.max(
        0,
        Math.round(unitPriceDeltaCents * payableQty),
      );
      anomalies.push({
        code: 'UNIT_PRICE_CRITICAL',
        category: 'PRICE',
        severity: AuditSeverity.CRITICAL,
        weight: 46,
        title: `+${unitPriceVariancePct.toFixed(1)}% unit price inflation on "${poItem.description}"`,
        detail: `Invoiced unit price (${formatIdrFromCents(invoiceUnitPriceCents)}) exceeds contracted PO unit price (${formatIdrFromCents(poUnitPriceCents)}) by +${unitPriceVariancePct.toFixed(2)}%, breaching the ${critPct}% critical tolerance threshold.`,
        financialImpactCents:
          priceImpactCents > 0
            ? priceImpactCents
            : Math.max(0, Math.round(unitPriceDeltaCents * invoicedQty)),
      });
    } else if (unitPriceVariancePct > warnPct) {
      hasMinorVariance = true;
      if (lineStatus === 'MATCHED') lineStatus = 'WARNING';
      lineFlags.push('UNIT_PRICE_WARNING');
      anomalies.push({
        code: 'UNIT_PRICE_WARNING',
        category: 'PRICE',
        severity: AuditSeverity.MEDIUM,
        weight: 24,
        title: `+${unitPriceVariancePct.toFixed(1)}% unit price variance on "${poItem.description}"`,
        detail: `Invoiced unit price (${formatIdrFromCents(invoiceUnitPriceCents)}) is +${unitPriceVariancePct.toFixed(2)}% above PO price (${formatIdrFromCents(poUnitPriceCents)}), within warning tolerance (${warnPct}%–${critPct}%).`,
        financialImpactCents: Math.max(
          0,
          Math.round(unitPriceDeltaCents * invoicedQty),
        ),
      });
    } else if (unitPriceDeltaCents > 0) {
      hasMinorVariance = true;
      if (lineStatus === 'MATCHED') lineStatus = 'WARNING';
      lineFlags.push('UNIT_PRICE_MINOR');
      anomalies.push({
        code: 'UNIT_PRICE_MINOR',
        category: 'PRICE',
        severity: AuditSeverity.LOW,
        weight: 10,
        title: `Sub-tolerance price delta (+${unitPriceVariancePct.toFixed(2)}%) on "${poItem.description}"`,
        detail: `Invoiced unit price differs slightly from contracted PO rate (${formatIdrFromCents(invoiceUnitPriceCents)} vs ${formatIdrFromCents(poUnitPriceCents)}).`,
        financialImpactCents: Math.max(
          0,
          Math.round(unitPriceDeltaCents * invoicedQty),
        ),
      });
    }

    lineMatrix.push({
      invoiceItemId: invLine.id,
      poItemId: poItem.id,
      description: poItem.description,
      unit: poItem.unit,
      orderedQty,
      receivedQty,
      previouslyInvoicedQty,
      invoicedQty,
      qtyDeltaVsReceived,
      qtyDeltaVsOrdered,
      poUnitPriceCents,
      invoiceUnitPriceCents,
      unitPriceDeltaCents,
      unitPriceVariancePct,
      poLineSubtotalCents,
      grnLineSubtotalCents,
      invoiceLineSubtotalCents,
      fairPayableLineCents,
      overbillingCents,
      lineStatus,
      flags: lineFlags,
    });
  }

  return {
    computedLinesSubtotalCents,
    fairPayableSubtotalCents,
    totalLineOverbillingCents,
    hasHardLineMismatch,
    hasMinorVariance,
  };
}

export function evaluateTaxAndTotals(params: {
  invoice: MatchEngineInput['invoice'];
  po: MatchEngineInput['purchaseOrder'];
  computedLinesSubtotalCents: number;
  fairPayableSubtotalCents: number;
  totalLineOverbillingCents: number;
  anomalies: DetectedAnomaly[];
}) {
  const {
    invoice,
    po,
    computedLinesSubtotalCents,
    fairPayableSubtotalCents,
    totalLineOverbillingCents,
    anomalies,
  } = params;

  const invoiceSubtotalCents = Math.round(Number(invoice.subtotalCents));
  const invoiceTaxCents = Math.round(Number(invoice.taxCents));
  const invoiceTotalCents = Math.round(Number(invoice.totalCents));
  const poSubtotalCents = Math.round(Number(po.subtotalCents));
  const poTaxCents = Math.round(Number(po.taxCents));
  let hasHardLineMismatch = false;

  if (Math.abs(computedLinesSubtotalCents - invoiceSubtotalCents) > 100) {
    hasHardLineMismatch = true;
    const diff = Math.max(0, invoiceSubtotalCents - computedLinesSubtotalCents);
    anomalies.push({
      code: 'SUBTOTAL_MATH_MISMATCH',
      category: 'TAX_TOTAL',
      severity: AuditSeverity.HIGH,
      weight: 34,
      title: 'Invoice header subtotal does not equal sum of line items',
      detail: `Header subtotal (${formatIdrFromCents(invoiceSubtotalCents)}) diverges from extended line items sum (${formatIdrFromCents(computedLinesSubtotalCents)}).`,
      financialImpactCents: diff,
    });
  }

  if (
    Math.abs(invoiceSubtotalCents + invoiceTaxCents - invoiceTotalCents) > 100
  ) {
    hasHardLineMismatch = true;
    const diff = Math.max(
      0,
      invoiceTotalCents - (invoiceSubtotalCents + invoiceTaxCents),
    );
    anomalies.push({
      code: 'TOTAL_MATH_MISMATCH',
      category: 'TAX_TOTAL',
      severity: AuditSeverity.HIGH,
      weight: 36,
      title: 'Invoice gross total arithmetic mismatch',
      detail: `Invoice total (${formatIdrFromCents(invoiceTotalCents)}) does not equal subtotal + tax (${formatIdrFromCents(invoiceSubtotalCents + invoiceTaxCents)}).`,
      financialImpactCents: diff,
    });
  }

  const poTaxRate = poSubtotalCents > 0 ? poTaxCents / poSubtotalCents : 0;
  const invTaxRate =
    invoiceSubtotalCents > 0 ? invoiceTaxCents / invoiceSubtotalCents : 0;
  const expectedFairTaxCents = Math.round(fairPayableSubtotalCents * poTaxRate);
  let excessTaxCents = 0;

  if (invTaxRate - poTaxRate > 0.01 && invoiceTaxCents > 0) {
    hasHardLineMismatch = true;
    excessTaxCents = Math.max(
      0,
      invoiceTaxCents - Math.round(invoiceSubtotalCents * poTaxRate),
    );
    anomalies.push({
      code: 'TAX_RATE_VARIANCE',
      category: 'TAX_TOTAL',
      severity: AuditSeverity.HIGH,
      weight: 30,
      title: `Tax rate variance (${(invTaxRate * 100).toFixed(1)}% billed vs ${(poTaxRate * 100).toFixed(1)}% contracted)`,
      detail: `Supplier billed ${formatIdrFromCents(invoiceTaxCents)} tax (${(invTaxRate * 100).toFixed(2)}%), exceeding the PO tax basis (${(poTaxRate * 100).toFixed(2)}%) by ${formatIdrFromCents(excessTaxCents)}.`,
      financialImpactCents: excessTaxCents,
    });
  }

  const fairPayableTotalCents = fairPayableSubtotalCents + expectedFairTaxCents;
  const preventedOverbillingCents = Math.max(
    totalLineOverbillingCents + excessTaxCents,
    Math.max(0, invoiceTotalCents - fairPayableTotalCents),
  );

  return {
    invoiceTotalCents,
    fairPayableTotalCents,
    preventedOverbillingCents,
    hasHardLineMismatch,
  };
}

export function evaluateDuplicateBilling(params: {
  invoice: MatchEngineInput['invoice'];
  vendor: MatchEngineInput['vendor'];
  peerVendorInvoices: MatchEngineInput['peerVendorInvoices'];
  invoiceTotalCents: number;
  dupWindowDays: number;
  anomalies: DetectedAnomaly[];
}): boolean {
  const {
    invoice,
    vendor,
    peerVendorInvoices,
    invoiceTotalCents,
    dupWindowDays,
    anomalies,
  } = params;
  const normalizedCurrentNo = normalizeInvoiceCode(invoice.invoiceNumber);
  const dupWindowMs = dupWindowDays * 86_400_000;

  for (const peer of peerVendorInvoices) {
    if (peer.id === invoice.id || peer.status === 'REJECTED') continue;

    const currentIsApproved = invoice.status === 'APPROVED';
    const peerIsApproved = peer.status === 'APPROVED';
    if (currentIsApproved && !peerIsApproved) continue;
    if (
      currentIsApproved === peerIsApproved &&
      invoice.invoiceDate.getTime() < peer.invoiceDate.getTime()
    ) {
      continue;
    }

    const peerNorm = normalizeInvoiceCode(peer.invoiceNumber);
    if (normalizedCurrentNo.length >= 4 && normalizedCurrentNo === peerNorm) {
      anomalies.push({
        code: 'DUPLICATE_INVOICE_NUMBER',
        category: 'DUPLICATE',
        severity: AuditSeverity.CRITICAL,
        weight: 68,
        title: `Near-duplicate invoice number collision (${peer.invoiceNumber})`,
        detail: `Invoice "${invoice.invoiceNumber}" matches normalized stem of active invoice "${peer.invoiceNumber}" from ${vendor.displayName} (${formatIdrFromCents(peer.totalCents)}). High risk of double disbursement.`,
        financialImpactCents: invoiceTotalCents,
      });
      return true;
    }

    const daysApart =
      Math.abs(invoice.invoiceDate.getTime() - peer.invoiceDate.getTime()) /
      86_400_000;
    if (
      invoiceTotalCents > 0 &&
      peer.totalCents === invoiceTotalCents &&
      Math.abs(invoice.invoiceDate.getTime() - peer.invoiceDate.getTime()) <=
        dupWindowMs
    ) {
      anomalies.push({
        code: 'DUPLICATE_AMOUNT_WINDOW',
        category: 'DUPLICATE',
        severity: AuditSeverity.CRITICAL,
        weight: 58,
        title: `Duplicate vendor billing amount within ${Math.max(1, Math.round(daysApart))}d window`,
        detail: `Identical invoice amount (${formatIdrFromCents(invoiceTotalCents)}) already submitted by ${vendor.displayName} on invoice ${peer.invoiceNumber} within a ${dupWindowDays}-day window.`,
        financialImpactCents: invoiceTotalCents,
      });
      return true;
    }
  }

  return false;
}

export function evaluateSplitPos(params: {
  po: MatchEngineInput['purchaseOrder'];
  vendor: MatchEngineInput['vendor'];
  peerVendorPurchaseOrders: MatchEngineInput['peerVendorPurchaseOrders'];
  splitWindowDays: number;
  splitThresholdCents: number;
  anomalies: DetectedAnomaly[];
}): boolean {
  const {
    po,
    vendor,
    peerVendorPurchaseOrders,
    splitWindowDays,
    splitThresholdCents,
    anomalies,
  } = params;
  const splitWindowMs = splitWindowDays * 86_400_000;
  const activeStatuses = new Set([
    'ISSUED',
    'PARTIALLY_RECEIVED',
    'FULLY_RECEIVED',
    'CLOSED',
  ]);
  const poTotalCents = Math.round(Number(po.totalCents));

  if (
    poTotalCents < splitThresholdCents &&
    poTotalCents >= splitThresholdCents * 0.35
  ) {
    const windowPos = peerVendorPurchaseOrders.filter(
      (candidate) =>
        candidate.id !== po.id &&
        activeStatuses.has(candidate.status) &&
        candidate.totalCents < splitThresholdCents &&
        candidate.totalCents >= splitThresholdCents * 0.35 &&
        Math.abs(candidate.createdAt.getTime() - po.createdAt.getTime()) <=
          splitWindowMs,
    );

    if (windowPos.length > 0) {
      const combinedSpendCents =
        poTotalCents +
        windowPos.reduce((sum, item) => sum + Number(item.totalCents), 0);
      if (combinedSpendCents >= splitThresholdCents) {
        const siblingRefs = windowPos.map((p) => p.number).join(', ');
        anomalies.push({
          code: 'SPLIT_PO_THRESHOLD_EVASION',
          category: 'SPLIT_PO',
          severity: AuditSeverity.HIGH,
          weight: 48,
          title: `Split-PO approval threshold evasion detected (${windowPos.length + 1} POs in ${splitWindowDays}d)`,
          detail: `${po.number} (${formatIdrFromCents(poTotalCents)}) and sibling order(s) ${siblingRefs} to ${vendor.displayName} were issued below the ${formatIdrFromCents(splitThresholdCents)} single-PO limit within ${splitWindowDays} days, totaling ${formatIdrFromCents(combinedSpendCents)}.`,
          financialImpactCents: 0,
        });
        return true;
      }
    }
  }

  return false;
}

export function evaluateVendorAndGovernance(params: {
  invoice: MatchEngineInput['invoice'];
  po: MatchEngineInput['purchaseOrder'];
  vendor: MatchEngineInput['vendor'];
  invoiceTotalCents: number;
  materialityCents: number;
  anomalies: DetectedAnomaly[];
}): boolean {
  const {
    invoice,
    po,
    vendor,
    invoiceTotalCents,
    materialityCents,
    anomalies,
  } = params;
  const poTotalCents = Math.round(Number(po.totalCents));
  let hasControlAnomaly = false;

  if (!vendor.isActive) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'VENDOR_INACTIVE',
      category: 'VENDOR_COMPLIANCE',
      severity: AuditSeverity.CRITICAL,
      weight: 60,
      title: 'Supplier master record is inactive / suspended',
      detail: `${vendor.legalName} is marked inactive in the vendor master directory. Disbursement is blocked.`,
      financialImpactCents: 0,
    });
  }

  if (vendor.bankAccountVerified === false) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'VENDOR_BANK_UNVERIFIED',
      category: 'VENDOR_COMPLIANCE',
      severity: AuditSeverity.HIGH,
      weight: 38,
      title: 'Unverified vendor beneficiary bank account',
      detail: `Remittance account ${vendor.bankAccountMasked ? `(${vendor.bankAccountMasked}) ` : ''}for ${vendor.displayName} has not passed treasury penny-drop / callback verification.`,
      financialImpactCents: 0,
    });
  }

  if ((!vendor.taxId || !vendor.taxId.trim()) && invoiceTotalCents >= materialityCents) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'VENDOR_TAX_ID_MISSING',
      category: 'VENDOR_COMPLIANCE',
      severity: AuditSeverity.MEDIUM,
      weight: 25,
      title: 'Missing vendor Tax ID (NPWP) on material invoice',
      detail: `${vendor.legalName} has no verified Tax ID on file for an invoice exceeding the ${formatIdrFromCents(materialityCents)} tax withholding threshold.`,
      financialImpactCents: 0,
    });
  }

  if (po.approvedById && po.createdById === po.approvedById) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'SOD_SELF_APPROVAL',
      category: 'GOVERNANCE',
      severity: AuditSeverity.HIGH,
      weight: 40,
      title: 'Segregation-of-duties violation: PO self-approval',
      detail: `Purchase order ${po.number} was created and approved by the same user identity.`,
      financialImpactCents: 0,
    });
  } else if (!po.approvedById && po.status !== 'DRAFT') {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'PO_MISSING_APPROVAL',
      category: 'GOVERNANCE',
      severity: AuditSeverity.HIGH,
      weight: 35,
      title: 'Purchase order issued without recorded approval sign-off',
      detail: `${po.number} transitioned to ${po.status} with no approver signature recorded.`,
      financialImpactCents: 0,
    });
  }

  if (
    po.issuedAt &&
    invoice.invoiceDate.getTime() < po.issuedAt.getTime() - 24 * 3_600_000
  ) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'INVOICE_PREDATES_PO',
      category: 'GOVERNANCE',
      severity: AuditSeverity.MEDIUM,
      weight: 28,
      title: 'Retroactive PO: Supplier invoice date precedes PO issuance',
      detail: `Invoice date (${invoice.invoiceDate.toISOString().slice(0, 10)}) is earlier than PO issue date (${po.issuedAt.toISOString().slice(0, 10)}), indicating after-the-fact purchase order creation.`,
      financialImpactCents: 0,
    });
  }

  if (
    po.issuedAt &&
    isWeekendUtc(po.issuedAt) &&
    invoiceTotalCents >= materialityCents
  ) {
    hasControlAnomaly = true;
    anomalies.push({
      code: 'WEEKEND_RUSH_EXECUTION',
      category: 'GOVERNANCE',
      severity: AuditSeverity.MEDIUM,
      weight: 20,
      title: 'Off-hours weekend PO issuance on material spend',
      detail: `Material purchase order ${po.number} (${formatIdrFromCents(poTotalCents)}) was issued outside standard business days (weekend UTC).`,
      financialImpactCents: 0,
    });
  }

  return hasControlAnomaly;
}

export function computeMatchVerdict(params: {
  anomalies: DetectedAnomaly[];
  isDuplicateInvoice: boolean;
  hasControlAnomaly: boolean;
  hasHardLineMismatch: boolean;
  hasMinorVariance: boolean;
  preventedOverbillingCents: number;
}) {
  const {
    anomalies,
    isDuplicateInvoice,
    hasControlAnomaly,
    hasHardLineMismatch,
    hasMinorVariance,
    preventedOverbillingCents,
  } = params;

  const rawScore = anomalies.reduce((sum, a) => sum + a.weight, 0);
  const riskScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  const severity: AuditSeverity =
    riskScore >= 75
      ? AuditSeverity.CRITICAL
      : riskScore >= 45
        ? AuditSeverity.HIGH
        : riskScore >= 20
          ? AuditSeverity.MEDIUM
          : AuditSeverity.LOW;

  let matchStatus: ThreeWayMatchStatus;
  if (isDuplicateInvoice || (hasControlAnomaly && !hasHardLineMismatch)) {
    matchStatus = ThreeWayMatchStatus.FLAGGED;
  } else if (hasHardLineMismatch) {
    matchStatus = ThreeWayMatchStatus.MISMATCH;
  } else if (hasMinorVariance || riskScore >= 20) {
    matchStatus = ThreeWayMatchStatus.PARTIAL_VARIANCE;
  } else {
    matchStatus = ThreeWayMatchStatus.MATCHED;
  }

  let recommendedAction: AuditRecommendedAction;
  if (
    isDuplicateInvoice ||
    hasHardLineMismatch ||
    (preventedOverbillingCents > 0 && riskScore >= 40)
  ) {
    recommendedAction = AuditRecommendedAction.DISPUTE_VENDOR;
  } else if (
    matchStatus === ThreeWayMatchStatus.FLAGGED ||
    matchStatus === ThreeWayMatchStatus.PARTIAL_VARIANCE
  ) {
    recommendedAction = AuditRecommendedAction.HOLD_FOR_REVIEW;
  } else {
    recommendedAction = AuditRecommendedAction.APPROVE;
  }

  return { riskScore, severity, matchStatus, recommendedAction };
}
