import { isTransientDbDisconnect } from './match-audit-db.helper';
import { computeMatchAuditKpis } from './match-audit-presenter';

describe('match-audit helpers', () => {
  it('computes overview KPIs accurately across matched and flagged invoices', () => {
    const kpis = computeMatchAuditKpis([
      {
        totalCents: 100_000,
        audit: {
          matchStatus: 'MATCHED',
          severity: 'LOW',
          preventedOverbillingCents: 0,
          anomalies: [],
        },
      },
      {
        totalCents: 250_000,
        audit: {
          matchStatus: 'MISMATCH',
          severity: 'CRITICAL',
          preventedOverbillingCents: 45_000,
          anomalies: [{ code: 'PRICE' }, { code: 'QTY' }],
        },
      },
      {
        totalCents: 150_000,
        audit: {
          matchStatus: 'PARTIAL_VARIANCE',
          severity: 'HIGH',
          preventedOverbillingCents: 12_000,
          anomalies: [{ code: 'TAX' }],
        },
      },
    ]);

    expect(kpis).toEqual({
      totalAuditedSpendCents: 500_000,
      auditedInvoiceCount: 3,
      matchedCount: 1,
      matchRatePct: 33.3,
      flaggedAnomalyCount: 2,
      totalAnomalyFlags: 3,
      preventedOverbillingCents: 57_000,
      highCriticalCount: 2,
    });
  });

  it('defaults matchRatePct to 100 when there are no audited invoices', () => {
    const kpis = computeMatchAuditKpis([]);
    expect(kpis.matchRatePct).toBe(100);
    expect(kpis.auditedInvoiceCount).toBe(0);
    expect(kpis.totalAuditedSpendCents).toBe(0);
  });

  it('classifies Prisma transient disconnect codes and network errors cleanly', () => {
    expect(isTransientDbDisconnect({ code: 'P1017' })).toBe(true);
    expect(isTransientDbDisconnect({ code: 'P2024' })).toBe(true);
    expect(
      isTransientDbDisconnect(new Error('Server has closed the connection')),
    ).toBe(true);
    expect(isTransientDbDisconnect({ code: 'P2002' })).toBe(false);
    expect(isTransientDbDisconnect(new Error('Invalid invoice total'))).toBe(
      false,
    );
  });
});
