import { AiNarrativeService } from './ai-narrative.service';
import { evaluateThreeWayMatch } from './match-engine';

describe('AiNarrativeService (Resilient Fallback & Gemini Integration)', () => {
  const sampleEval = evaluateThreeWayMatch({
    invoice: {
      id: 'inv-2',
      invoiceNumber: 'INV-2026-9002',
      invoiceDate: new Date('2026-12-05T09:00:00.000Z'),
      createdAt: new Date('2026-12-05T09:30:00.000Z'),
      submittedAt: new Date('2026-12-05T09:30:00.000Z'),
      status: 'SUBMITTED',
      subtotalCents: 21_240_000_000,
      taxCents: 0,
      totalCents: 21_240_000_000,
      createdById: 'u1',
      items: [
        {
          id: 'ii-1',
          purchaseOrderItemId: 'pi-1',
          description: 'Edge Workstation',
          unit: 'unit',
          quantityInvoiced: 15,
          unitPriceCents: 1_416_000_000,
        },
      ],
    },
    purchaseOrder: {
      id: 'po-2',
      number: 'PO-2026-1002',
      status: 'FULLY_RECEIVED',
      subtotalCents: 18_000_000_000,
      taxCents: 0,
      totalCents: 18_000_000_000,
      createdAt: new Date('2026-12-01T09:00:00.000Z'),
      approvedAt: new Date('2026-12-01T10:00:00.000Z'),
      issuedAt: new Date('2026-12-01T11:00:00.000Z'),
      createdById: 'u-proc',
      approvedById: 'u-mgr',
      items: [
        {
          id: 'pi-1',
          description: 'Edge Workstation',
          unit: 'unit',
          quantityOrdered: 15,
          quantityReceived: 15,
          unitPriceCents: 1_200_000_000,
        },
      ],
      receipts: [
        {
          id: 'gr-2',
          receiptNumber: 'GRN-2026-502',
          receivedAt: new Date('2026-12-03T10:00:00.000Z'),
          items: [{ purchaseOrderItemId: 'pi-1', quantityReceived: 15 }],
        },
      ],
    },
    vendor: {
      id: 'v-2',
      legalName: 'PT Apex Hardware',
      displayName: 'Apex Hardware',
      taxId: '02.419.773.8-054.000',
      email: 'billing@apex.co.id',
      isActive: true,
      bankAccountVerified: true,
    },
    peerVendorInvoices: [],
    peerVendorPurchaseOrders: [],
  });

  const ctx = {
    invoiceNumber: 'INV-2026-9002',
    invoiceDate: new Date('2026-12-05T09:00:00.000Z'),
    invoiceTotalCents: 21_240_000_000,
    poNumber: 'PO-2026-1002',
    poTotalCents: 18_000_000_000,
    receiptNumbers: ['GRN-2026-502'],
    vendorName: 'Apex Hardware',
    vendorLegalName: 'PT Apex Hardware',
    vendorEmail: 'billing@apex.co.id',
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('produces rich deterministic narrative when GEMINI_API_KEY is not configured', async () => {
    const config: any = { get: jest.fn(() => undefined) };
    const service = new AiNarrativeService(config);

    const narrative = await service.generateNarrative(sampleEval, ctx);
    expect(narrative.aiSource).toBe('deterministic-engine');
    expect(narrative.aiSummary).toContain('INV-2026-9002');
    expect(narrative.aiRootCause).toContain('UNIT_PRICE_CRITICAL');
    expect(narrative.aiDisputeDraft).toContain(
      'FORMAL INVOICE DISPUTE & CREDIT NOTE REQUEST',
    );
  });

  it('gracefully falls back to deterministic narrative when Gemini API returns 429 or fails', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: false, status: 429 } as any);

    const service = new AiNarrativeService(config);
    const narrative = await service.generateNarrative(sampleEval, ctx);
    expect(narrative.aiSource).toBe('deterministic-engine');
    expect(narrative.aiSummary.length).toBeGreaterThan(40);
  });

  it('parses structured Gemini output when live API succeeds', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    executiveSummary: 'Gemini summary of +18% variance.',
                    rootCauseAnalysis: '1. Unit price inflated above PO.',
                    vendorDisputeNote: 'Dear Apex, please issue credit memo.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    } as any);

    const service = new AiNarrativeService(config);
    const narrative = await service.generateNarrative(sampleEval, ctx);
    expect(narrative.aiSource).toBe('gemini');
    expect(narrative.aiSummary).toBe('Gemini summary of +18% variance.');
    expect(narrative.aiDisputeDraft).toContain('credit memo');
  });
});
