import {
  AuditRecommendedAction,
  AuditSeverity,
  ThreeWayMatchStatus,
} from '@prisma/client';
import {
  evaluateThreeWayMatch,
  MatchEngineInput,
} from './match-engine';

function makeBaseInput(): MatchEngineInput {
  const baseDate = new Date('2026-12-03T09:00:00.000Z'); // Thursday
  return {
    invoice: {
      id: 'inv-1',
      invoiceNumber: 'INV-2026-4101',
      invoiceDate: new Date('2026-12-05T10:00:00.000Z'),
      createdAt: new Date('2026-12-05T10:30:00.000Z'),
      submittedAt: new Date('2026-12-05T10:30:00.000Z'),
      status: 'SUBMITTED',
      subtotalCents: 10_000_000_000, // Rp 100.000.000
      taxCents: 1_100_000_000,       // Rp 11.000.000 (11%)
      totalCents: 11_100_000_000,    // Rp 111.000.000
      createdById: 'user-proc',
      items: [
        {
          id: 'inv-item-1',
          purchaseOrderItemId: 'po-item-1',
          description: 'NVMe Storage Node',
          unit: 'node',
          quantityInvoiced: 10,
          unitPriceCents: 1_000_000_000, // Rp 10.000.000
        },
      ],
    },
    purchaseOrder: {
      id: 'po-1',
      number: 'PO-2026-1001',
      status: 'FULLY_RECEIVED',
      subtotalCents: 10_000_000_000,
      taxCents: 1_100_000_000,
      totalCents: 11_100_000_000,
      createdAt: baseDate,
      approvedAt: new Date('2026-12-03T10:00:00.000Z'),
      issuedAt: new Date('2026-12-03T11:00:00.000Z'),
      createdById: 'user-proc',
      approvedById: 'user-mgr',
      items: [
        {
          id: 'po-item-1',
          description: 'NVMe Storage Node',
          unit: 'node',
          quantityOrdered: 10,
          quantityReceived: 10,
          unitPriceCents: 1_000_000_000,
        },
      ],
      receipts: [
        {
          id: 'grn-1',
          receiptNumber: 'GRN-2026-501',
          receivedAt: new Date('2026-12-04T14:00:00.000Z'),
          items: [
            {
              purchaseOrderItemId: 'po-item-1',
              quantityReceived: 10,
            },
          ],
        },
      ],
    },
    vendor: {
      id: 'vendor-1',
      legalName: 'PT Nusantara Cloud Systems Tbk',
      displayName: 'Nusantara Cloud',
      taxId: '01.842.991.4-091.000',
      email: 'ar@nusantara.co.id',
      isActive: true,
      bankAccountMasked: 'BCA •••• 4410',
      bankAccountVerified: true,
    },
    peerVendorInvoices: [],
    peerVendorPurchaseOrders: [],
  };
}

describe('evaluateThreeWayMatch (Deterministic 3-Way Match Engine)', () => {
  it('verifies a clean 3-way matched transaction with riskScore 0 and APPROVE action', () => {
    const result = evaluateThreeWayMatch(makeBaseInput());
    expect(result.riskScore).toBe(0);
    expect(result.severity).toBe(AuditSeverity.LOW);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.MATCHED);
    expect(result.recommendedAction).toBe(AuditRecommendedAction.APPROVE);
    expect(result.preventedOverbillingCents).toBe(0);
    expect(result.anomalies).toHaveLength(0);
    expect(result.lineMatrix[0]?.lineStatus).toBe('MATCHED');
  });

  it('flags +18% unit price inflation as MISMATCH and computes exact prevented overbilling', () => {
    const input = makeBaseInput();
    input.purchaseOrder.taxCents = 0;
    input.purchaseOrder.totalCents = 10_000_000_000;
    input.invoice.items[0]!.unitPriceCents = 1_180_000_000; // +18%
    input.invoice.subtotalCents = 11_800_000_000;
    input.invoice.taxCents = 0;
    input.invoice.totalCents = 11_800_000_000;

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.MISMATCH);
    expect(result.recommendedAction).toBe(
      AuditRecommendedAction.DISPUTE_VENDOR,
    );
    expect(result.preventedOverbillingCents).toBe(1_800_000_000); // Rp 18.000.000
    expect(result.anomalies.some((a) => a.code === 'UNIT_PRICE_CRITICAL')).toBe(
      true,
    );
    expect(result.lineMatrix[0]?.unitPriceVariancePct).toBe(18);
  });

  it('flags warning-band price variance (>2% and <=5%) as PARTIAL_VARIANCE with HOLD_FOR_REVIEW', () => {
    const input = makeBaseInput();
    input.purchaseOrder.taxCents = 0;
    input.purchaseOrder.totalCents = 10_000_000_000;
    input.invoice.items[0]!.unitPriceCents = 1_035_000_000; // +3.5%
    input.invoice.subtotalCents = 10_350_000_000;
    input.invoice.taxCents = 0;
    input.invoice.totalCents = 10_350_000_000;

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.PARTIAL_VARIANCE);
    expect(result.recommendedAction).toBe(
      AuditRecommendedAction.HOLD_FOR_REVIEW,
    );
    expect(result.anomalies.some((a) => a.code === 'UNIT_PRICE_WARNING')).toBe(
      true,
    );
  });

  it('detects over-billed partial delivery (Invoiced Qty > Received GRN Qty)', () => {
    const input = makeBaseInput();
    input.purchaseOrder.taxCents = 0;
    input.purchaseOrder.totalCents = 10_000_000_000;
    input.purchaseOrder.status = 'PARTIALLY_RECEIVED';
    input.purchaseOrder.items[0]!.quantityReceived = 6;
    input.purchaseOrder.receipts[0]!.items[0]!.quantityReceived = 6;
    input.invoice.taxCents = 0;
    input.invoice.subtotalCents = 10_000_000_000;
    input.invoice.totalCents = 10_000_000_000; // Billed 10 units while only 6 arrived

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.MISMATCH);
    expect(result.recommendedAction).toBe(
      AuditRecommendedAction.DISPUTE_VENDOR,
    );
    expect(result.anomalies.some((a) => a.code === 'QTY_EXCEEDS_GRN')).toBe(
      true,
    );
    expect(result.preventedOverbillingCents).toBe(4_000_000_000); // 4 unreceived nodes @ Rp 10M
  });

  it('detects duplicate invoice number stem and short-window identical vendor billing', () => {
    const input = makeBaseInput();
    input.invoice.invoiceNumber = 'INV-2026-4101-DUP';
    input.peerVendorInvoices = [
      {
        id: 'inv-original',
        invoiceNumber: 'INV-2026-4101',
        invoiceDate: new Date('2026-12-02T10:00:00.000Z'),
        status: 'APPROVED',
        totalCents: 11_100_000_000,
        purchaseOrderId: 'po-other',
        items: [],
      },
    ];

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.FLAGGED);
    expect(result.recommendedAction).toBe(
      AuditRecommendedAction.DISPUTE_VENDOR,
    );
    expect(
      result.anomalies.some((a) => a.code === 'DUPLICATE_INVOICE_NUMBER'),
    ).toBe(true);
    expect(result.preventedOverbillingCents).toBe(11_100_000_000);

    // Original already-approved invoice must remain clean (no double-counting)
    const original = makeBaseInput();
    original.invoice.status = 'APPROVED';
    original.invoice.invoiceDate = new Date('2026-12-04T16:00:00.000Z');
    original.peerVendorInvoices = [
      {
        id: 'inv-dup',
        invoiceNumber: 'INV-2026-4101-DUP',
        invoiceDate: new Date('2026-12-06T10:00:00.000Z'),
        status: 'SUBMITTED',
        totalCents: 11_100_000_000,
        purchaseOrderId: 'po-1',
        items: [],
      },
    ];
    const originalResult = evaluateThreeWayMatch(original);
    expect(originalResult.matchStatus).toBe(ThreeWayMatchStatus.MATCHED);
    expect(originalResult.preventedOverbillingCents).toBe(0);
  });

  it('detects split-PO approval threshold evasion within a 7-day window', () => {
    const input = makeBaseInput();
    input.purchaseOrder.subtotalCents = 6_400_000_000; // Rp 64M (< Rp 100M threshold)
    input.purchaseOrder.taxCents = 0;
    input.purchaseOrder.totalCents = 6_400_000_000;
    input.purchaseOrder.items[0]!.quantityOrdered = 4;
    input.purchaseOrder.items[0]!.quantityReceived = 4;
    input.purchaseOrder.items[0]!.unitPriceCents = 1_600_000_000;
    input.purchaseOrder.receipts[0]!.items[0]!.quantityReceived = 4;
    input.invoice.subtotalCents = 6_400_000_000;
    input.invoice.taxCents = 0;
    input.invoice.totalCents = 6_400_000_000;
    input.invoice.items[0]!.quantityInvoiced = 4;
    input.invoice.items[0]!.unitPriceCents = 1_600_000_000;

    input.peerVendorPurchaseOrders = [
      {
        id: 'po-sibling',
        number: 'PO-2026-1001B',
        totalCents: 6_200_000_000, // Rp 62M -> combined Rp 126M >= Rp 100M!
        createdAt: new Date('2026-12-05T09:00:00.000Z'),
        issuedAt: new Date('2026-12-05T11:00:00.000Z'),
        status: 'ISSUED',
      },
    ];

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.FLAGGED);
    expect(result.recommendedAction).toBe(
      AuditRecommendedAction.HOLD_FOR_REVIEW,
    );
    expect(
      result.anomalies.some((a) => a.code === 'SPLIT_PO_THRESHOLD_EVASION'),
    ).toBe(true);
  });

  it('flags unverified vendor bank account, missing Tax ID, and PO self-approval', () => {
    const input = makeBaseInput();
    input.vendor.taxId = null;
    input.vendor.bankAccountVerified = false;
    input.purchaseOrder.approvedById = input.purchaseOrder.createdById;

    const result = evaluateThreeWayMatch(input);
    expect(result.matchStatus).toBe(ThreeWayMatchStatus.FLAGGED);
    expect(result.severity).toBe(AuditSeverity.CRITICAL);
    expect(
      result.anomalies.map((a) => a.code),
    ).toEqual(
      expect.arrayContaining([
        'VENDOR_BANK_UNVERIFIED',
        'VENDOR_TAX_ID_MISSING',
        'SOD_SELF_APPROVAL',
      ]),
    );
  });
});
