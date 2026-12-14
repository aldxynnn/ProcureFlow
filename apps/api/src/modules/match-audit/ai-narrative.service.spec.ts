import { AiNarrativeService } from './ai-narrative.service';
import {
  DEFAULT_GEMINI_MODEL,
  DETERMINISTIC_ENGINE_ID,
} from './gemini-client.service';
import { evaluateThreeWayMatch } from './match-engine';

describe('AiNarrativeService (Gemini 4 Fallback Chain & Deterministic Engine)', () => {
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
    expect(narrative.aiSource).toBe(DETERMINISTIC_ENGINE_ID);
    expect(narrative.aiSummary).toContain('INV-2026-9002');
    expect(narrative.aiRootCause).toContain('UNIT_PRICE_CRITICAL');
    expect(narrative.aiDisputeDraft).toContain(
      'FORMAL INVOICE DISPUTE & CREDIT NOTE REQUEST',
    );
    expect(service.getEngineStatus().defaultModel).toBe('gemini-4-hydrogen');
  });

  it('walks the full fallback chain on 429/timeout before falling back to deterministic-engine', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: false, status: 429 } as any);

    const service = new AiNarrativeService(config);
    const narrative = await service.generateNarrative(sampleEval, ctx);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('gemini-4-hydrogen');
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('gemini-3.8-flash');
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain('gemini-3.5-flash-lite');
    expect(narrative.aiSource).toBe(DETERMINISTIC_ENGINE_ID);
    expect(narrative.fallbackUsed).toBe(true);
  });

  it('succeeds on fallback model when primary model returns 429 and sends key via header', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 429 } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      executiveSummary:
                        'Fallback Gemini summary of +18% variance on INV-2026-9002.',
                      rootCauseAnalysis:
                        '1. Unit price inflated 18% above PO-2026-1002.',
                      vendorDisputeNote:
                        'Dear Apex Hardware, please issue a credit memo.',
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

    expect(narrative.aiSource).toBe('gemini-3.8-flash');
    expect(narrative.fallbackUsed).toBe(true);
    expect(String(fetchSpy.mock.calls[0]?.[0])).not.toContain('test-gemini-key');
    expect(
      (fetchSpy.mock.calls[0]?.[1] as any)?.headers?.['x-goog-api-key'],
    ).toBe('test-gemini-key');
  });

  it('uses gemini-4-hydrogen by default when live API succeeds', async () => {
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
                    executiveSummary:
                      'Gemini 4 Hydrogen summary of +18% variance.',
                    rootCauseAnalysis: '1. Unit price inflated above PO.',
                    vendorDisputeNote:
                      'Dear Apex, please issue a formal credit memo.',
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
    expect(narrative.aiSource).toBe(DEFAULT_GEMINI_MODEL);
    expect(narrative.aiSummary).toBe(
      'Gemini 4 Hydrogen summary of +18% variance.',
    );
    expect(narrative.aiDisputeDraft).toContain('credit memo');
    expect(narrative.fallbackUsed).toBe(false);
  });

  it('caches short cooldown on 429/404 models so consecutive batch calls go straight to healthy fallback', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    const okPayload = {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    executiveSummary: 'Fast fallback summary of +18% variance.',
                    rootCauseAnalysis: '1. Unit price inflated above PO.',
                    vendorDisputeNote: 'Dear Apex, please issue a credit memo.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 429 } as any)
      .mockResolvedValueOnce({ ok: false, status: 404 } as any)
      .mockResolvedValueOnce(okPayload as any)
      .mockResolvedValueOnce(okPayload as any);

    const service = new AiNarrativeService(config);
    const first = await service.generateNarrative(sampleEval, ctx);
    const second = await service.generateNarrative(sampleEval, ctx);

    expect(first.aiSource).toBe('gemini-3.5-flash-lite');
    expect(second.aiSource).toBe('gemini-3.5-flash-lite');
    expect(second.fallbackUsed).toBe(true);
    // 3 calls on first pass + only 1 direct call on second pass (skipped cooled-down models)
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(String(fetchSpy.mock.calls[3]?.[0])).toContain(
      'gemini-3.5-flash-lite',
    );
  });

  it('short-circuits immediately to deterministic-engine when all models are cooling down', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: false, status: 429 } as any);

    const service = new AiNarrativeService(config);
    const first = await service.generateNarrative(sampleEval, ctx);
    const second = await service.generateNarrative(sampleEval, ctx);

    expect(first.aiSource).toBe(DETERMINISTIC_ENGINE_ID);
    expect(second.aiSource).toBe(DETERMINISTIC_ENGINE_ID);
    // First call probes all 3 models; second call skips them while cooling down
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('falls back to next model when primary returns malformed JSON failing Zod schema validation', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'test-gemini-key' : undefined,
      ),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ executiveSummary: 'short' }) }],
              },
            },
          ],
        }),
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      executiveSummary:
                        'Recovered via gemini-3.8-flash after Zod rejection.',
                      rootCauseAnalysis:
                        '1. Unit price inflated 18% above PO-2026-1002.',
                      vendorDisputeNote:
                        'Dear Apex Hardware, please issue a revised invoice.',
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

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(narrative.aiSource).toBe('gemini-3.8-flash');
    expect(narrative.fallbackUsed).toBe(true);
  });

  it('aborts immediately to deterministic-engine on 401 invalid API key without calling fallback models', async () => {
    const config: any = {
      get: jest.fn((key: string) =>
        key === 'GEMINI_API_KEY' ? 'bad-api-key' : undefined,
      ),
    };
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: false, status: 401 } as any);

    const service = new AiNarrativeService(config);
    const narrative = await service.generateNarrative(sampleEval, ctx);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(narrative.aiSource).toBe(DETERMINISTIC_ENGINE_ID);
    expect(narrative.fallbackUsed).toBe(true);
  });
});
