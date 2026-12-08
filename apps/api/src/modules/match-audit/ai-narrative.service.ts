import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  formatIdrFromCents,
  MatchEvaluationResult,
} from './match-engine';

export interface NarrativeContext {
  invoiceNumber: string;
  invoiceDate: Date;
  invoiceTotalCents: number;
  poNumber: string;
  poTotalCents: number;
  receiptNumbers: string[];
  vendorName: string;
  vendorLegalName: string;
  vendorEmail: string | null;
}

export interface GeneratedAuditNarrative {
  aiSummary: string;
  aiRootCause: string;
  aiDisputeDraft: string;
  aiSource: 'gemini' | 'deterministic-engine';
}

export function buildDeterministicAuditNarrative(
  evaluation: MatchEvaluationResult,
  ctx: NarrativeContext,
): GeneratedAuditNarrative {
  const grnRefs = ctx.receiptNumbers.length
    ? ctx.receiptNumbers.join(', ')
    : 'No GRN recorded';

  if (
    evaluation.matchStatus === 'MATCHED' &&
    evaluation.anomalies.length === 0
  ) {
    return {
      aiSummary: `Clean 3-way match verified across ${ctx.poNumber}, goods receipt (${grnRefs}), and supplier invoice ${ctx.invoiceNumber} (${formatIdrFromCents(ctx.invoiceTotalCents)}). Risk score ${evaluation.riskScore}/100 (LOW) — cleared for immediate payment approval.`,
      aiRootCause: `All ${evaluation.lineMatrix.length} billed line item(s) reconcile 100% against contracted PO unit prices and physically received GRN quantities. Supplier tax ID, beneficiary bank verification, and segregation-of-duties controls passed with zero exceptions.`,
      aiDisputeDraft: `No vendor dispute required. Invoice ${ctx.invoiceNumber} from ${ctx.vendorLegalName} matches ${ctx.poNumber} and ${grnRefs} in full (${formatIdrFromCents(ctx.invoiceTotalCents)}).`,
      aiSource: 'deterministic-engine',
    };
  }

  const topTitles = evaluation.anomalies
    .slice(0, 3)
    .map((a) => a.title)
    .join('; ');
  const savingsNote =
    evaluation.preventedOverbillingCents > 0
      ? ` Blocking disbursement as billed prevents ${formatIdrFromCents(evaluation.preventedOverbillingCents)} in direct overbilling exposure (fair payable basis: ${formatIdrFromCents(evaluation.fairPayableTotalCents)}).`
      : ' Payment should be held pending internal compliance sign-off.';

  const aiSummary = `Risk Score ${evaluation.riskScore}/100 (${evaluation.severity}) — ${evaluation.anomalies.length} control exception(s) detected on ${ctx.invoiceNumber} (${ctx.vendorName}) against ${ctx.poNumber}: ${topTitles}.${savingsNote}`;

  const rootCauseBullets = evaluation.anomalies
    .map(
      (a, idx) =>
        `${idx + 1}. [${a.code} · ${a.severity}] ${a.detail}${a.financialImpactCents > 0 ? ` (Exposure: ${formatIdrFromCents(a.financialImpactCents)})` : ''}`,
    )
    .join('\n');

  const aiRootCause = `3-Way Match & Compliance Audit compared ${ctx.poNumber} (${formatIdrFromCents(ctx.poTotalCents)}), GRN (${grnRefs}), and Invoice ${ctx.invoiceNumber} (${formatIdrFromCents(ctx.invoiceTotalCents)}):\n${rootCauseBullets}`;

  const lineBreakdown = evaluation.lineMatrix
    .filter((l) => l.lineStatus !== 'MATCHED')
    .map(
      (l) =>
        `- ${l.description}: PO ${l.orderedQty} ${l.unit} @ ${formatIdrFromCents(l.poUnitPriceCents)} | GRN Received ${l.receivedQty} ${l.unit} | Invoiced ${l.invoicedQty} ${l.unit} @ ${formatIdrFromCents(l.invoiceUnitPriceCents)} (Overcharge: ${formatIdrFromCents(l.overbillingCents)})`,
    )
    .join('\n');

  const actionHeader =
    evaluation.recommendedAction === 'DISPUTE_VENDOR'
      ? `FORMAL INVOICE DISPUTE & CREDIT NOTE REQUEST — ${ctx.invoiceNumber}`
      : `INTERNAL AP COMPLIANCE HOLD NOTICE — ${ctx.invoiceNumber}`;

  const aiDisputeDraft = [
    actionHeader,
    `To: Accounts Receivable, ${ctx.vendorLegalName}${ctx.vendorEmail ? ` <${ctx.vendorEmail}>` : ''}`,
    `Reference: Invoice ${ctx.invoiceNumber} | Purchase Order ${ctx.poNumber} | Goods Receipt ${grnRefs}`,
    '',
    `Dear ${ctx.vendorName} Billing Team,`,
    '',
    `During automated 3-way match verification against Purchase Order ${ctx.poNumber} and Goods Receipt (${grnRefs}), our Finance Control desk identified the following discrepancy(ies) on Invoice ${ctx.invoiceNumber} (billed at ${formatIdrFromCents(ctx.invoiceTotalCents)}):`,
    '',
    lineBreakdown ||
      evaluation.anomalies.map((a) => `- ${a.title}: ${a.detail}`).join('\n'),
    '',
    evaluation.preventedOverbillingCents > 0
      ? `Verified Payable Amount: ${formatIdrFromCents(evaluation.fairPayableTotalCents)} (Disputed Variance: ${formatIdrFromCents(evaluation.preventedOverbillingCents)}).`
      : `Invoice Status: Placed on temporary compliance hold pending documentation verification.`,
    '',
    evaluation.recommendedAction === 'DISPUTE_VENDOR'
      ? `Please issue a revised tax invoice or credit memo reflecting verified received quantities and contracted PO pricing so we can release payment promptly.`
      : `Please provide the requested compliance documentation / internal approval confirmation to release this hold.`,
    '',
    'Regards,',
    'Accounts Payable & Spend Control — ProcureFlow Finance',
  ].join('\n');

  return {
    aiSummary,
    aiRootCause,
    aiDisputeDraft,
    aiSource: 'deterministic-engine',
  };
}

@Injectable()
export class AiNarrativeService {
  private readonly logger = new Logger(AiNarrativeService.name);

  constructor(private readonly config: ConfigService) {}

  async generateNarrative(
    evaluation: MatchEvaluationResult,
    ctx: NarrativeContext,
    options?: { allowLiveLlm?: boolean },
  ): Promise<GeneratedAuditNarrative> {
    const fallback = buildDeterministicAuditNarrative(evaluation, ctx);
    const apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim();

    if (!apiKey || options?.allowLiveLlm === false) {
      return fallback;
    }

    const model =
      this.config.get<string>('GEMINI_MODEL')?.trim() || 'gemini-2.5-flash';

    const prompt = JSON.stringify({
      instruction:
        'You are an enterprise Chief Audit Executive & AP Controller. Given the deterministic 3-way match evaluation below, return strict JSON with keys "executiveSummary" (2 concise sentences), "rootCauseAnalysis" (bulleted numbered root-cause breakdown citing exact PO/GRN/Invoice numbers and IDR figures), and "vendorDisputeNote" (professional ready-to-send email/memo to vendor or internal hold memo). Do not invent numbers.',
      context: {
        ...ctx,
        invoiceDate: ctx.invoiceDate.toISOString().slice(0, 10),
        invoiceTotalFormatted: formatIdrFromCents(ctx.invoiceTotalCents),
        poTotalFormatted: formatIdrFromCents(ctx.poTotalCents),
        preventedOverbillingFormatted: formatIdrFromCents(
          evaluation.preventedOverbillingCents,
        ),
        fairPayableFormatted: formatIdrFromCents(
          evaluation.fairPayableTotalCents,
        ),
      },
      evaluation,
    });

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.15,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(8000),
        },
      );

      if (!response.ok) {
        this.logger.warn(
          `Gemini API returned HTTP ${response.status}; using deterministic fallback.`,
        );
        return fallback;
      }

      const payload: any = await response.json();
      const rawText =
        payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (!rawText) return fallback;

      const parsed = JSON.parse(rawText);
      if (
        typeof parsed?.executiveSummary === 'string' &&
        parsed.executiveSummary.trim() &&
        typeof parsed?.rootCauseAnalysis === 'string' &&
        parsed.rootCauseAnalysis.trim() &&
        typeof parsed?.vendorDisputeNote === 'string' &&
        parsed.vendorDisputeNote.trim()
      ) {
        return {
          aiSummary: parsed.executiveSummary.trim(),
          aiRootCause: parsed.rootCauseAnalysis.trim(),
          aiDisputeDraft: parsed.vendorDisputeNote.trim(),
          aiSource: 'gemini',
        };
      }
      return fallback;
    } catch (error) {
      this.logger.warn(
        `Gemini narrative generation failed (${error instanceof Error ? error.message : 'unknown error'}); falling back to deterministic narrative.`,
      );
      return fallback;
    }
  }
}
