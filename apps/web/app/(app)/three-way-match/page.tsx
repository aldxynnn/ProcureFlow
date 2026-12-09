'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type BatchAuditJobResponse } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  canDecideMatchAudit,
  canRunMatchAudit,
  ROLE_LABELS,
  type AppRole,
} from '../../../lib/permissions';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
} from '../../../lib/format';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { InvoiceOcrModal } from '../../../components/invoice-ocr-modal';
import { AuditCopilotPanel } from '../../../components/audit-copilot-panel';
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  PrinterIcon,
  SearchIcon,
  ShieldIcon,
  SparklesAuditIcon,
  UploadIcon,
} from '../../../components/icons';

type FilterTab = 'ALL' | 'ANOMALIES' | 'HIGH_CRITICAL' | 'MATCHED';

const BATCH_POLL_INTERVAL_MS = 400;
const MAX_BATCH_POLL_RETRIES = 5;

function RiskMeter({
  score,
  severity,
}: {
  score: number;
  severity: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const fillColor =
    severity === 'CRITICAL' || severity === 'HIGH'
      ? 'bg-[#DC2626]'
      : severity === 'MEDIUM'
        ? 'bg-[#D97706]'
        : 'bg-[#16A34A]';

  const summaryLine =
    clamped >= 75
      ? 'Critical overbilling or duplicate exposure detected'
      : clamped >= 45
        ? 'Material variance requires finance review'
        : clamped >= 20
          ? 'Minor tolerance or compliance exception'
          : 'Verified within 3-way control tolerances';

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <div className="pf-num flex items-baseline gap-1">
          <span className="text-[28px] font-semibold leading-none tracking-[-0.03em] text-[#0F172A]">
            {clamped}
          </span>
          <span className="text-[13px] font-medium text-[#64748B]">/100</span>
        </div>
        <StatusBadge value={severity} />
      </div>

      {/* 4-Zone Linear Forensic Risk Meter */}
      <div
        className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EEF2F6]"
        aria-label={`Risk score ${clamped} out of 100`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillColor}`}
          style={{ width: `${Math.max(4, clamped)}%` }}
        />
      </div>

      <div className="pf-num mt-1.5 flex items-center justify-between text-[10px] font-medium text-[#64748B]">
        <span>0 · Clean</span>
        <span>45 · Hold</span>
        <span>75 · Critical</span>
        <span>100</span>
      </div>

      <p className="mt-2.5 text-[12px] text-[#475569]">{summaryLine}</p>
    </div>
  );
}

export default function ThreeWayMatchAuditPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [search, setSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [decisionNote, setDecisionNote] = useState('');
  const [showDisputeMemo, setShowDisputeMemo] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [batchJob, setBatchJob] = useState<BatchAuditJobResponse | null>(null);
  const [batchPollRetry, setBatchPollRetry] = useState(0);
  const [batchPollError, setBatchPollError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const initialQueryApplied = useRef(false);

  const overview = useQuery({
    queryKey: ['match-audits'],
    queryFn: api.matchAudits,
  });

  const items: any[] = useMemo(
    () => overview.data?.items ?? [],
    [overview.data?.items],
  );

  // Sync ?invoice=<id> query param once on mount if provided
  useEffect(() => {
    if (!items.length || initialQueryApplied.current) return;
    initialQueryApplied.current = true;
    if (typeof window !== 'undefined') {
      const fromUrl = new URLSearchParams(window.location.search).get('invoice');
      if (fromUrl && items.some((it) => it.invoiceId === fromUrl)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedInvoiceId(fromUrl);
      }
    }
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((row) => {
        if (filter === 'ANOMALIES' && row.audit.matchStatus === 'MATCHED') {
          return false;
        }
        if (
          filter === 'HIGH_CRITICAL' &&
          row.audit.severity !== 'HIGH' &&
          row.audit.severity !== 'CRITICAL'
        ) {
          return false;
        }
        if (filter === 'MATCHED' && row.audit.matchStatus !== 'MATCHED') {
          return false;
        }
        if (!q) return true;
        return (
          row.invoiceNumber.toLowerCase().includes(q) ||
          row.purchaseOrder.number.toLowerCase().includes(q) ||
          row.vendor.displayName.toLowerCase().includes(q) ||
          row.vendor.legalName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const riskDiff = (b.audit?.riskScore ?? 0) - (a.audit?.riskScore ?? 0);
        if (riskDiff !== 0) return riskDiff;
        return (
          (b.audit?.preventedOverbillingCents ?? 0) -
          (a.audit?.preventedOverbillingCents ?? 0)
        );
      });
  }, [items, filter, search]);

  const activeId = useMemo(() => {
    if (
      selectedInvoiceId &&
      items.some((row) => row.invoiceId === selectedInvoiceId)
    ) {
      return selectedInvoiceId;
    }
    return filteredItems[0]?.invoiceId ?? items[0]?.invoiceId ?? '';
  }, [selectedInvoiceId, items, filteredItems]);

  const detail = useQuery({
    queryKey: ['match-audit-detail', activeId],
    queryFn: () => api.matchAuditDetail(activeId),
    enabled: Boolean(activeId),
  });

  const selected = useMemo(
    () =>
      detail.data ?? items.find((row) => row.invoiceId === activeId) ?? null,
    [detail.data, items, activeId],
  );

  const notifyToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3800);
  }, []);

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['match-audits'] }),
      qc.invalidateQueries({ queryKey: ['match-audit-detail'] }),
      qc.invalidateQueries({ queryKey: ['invoices'] }),
      qc.invalidateQueries({ queryKey: ['orders'] }),
      qc.invalidateQueries({ queryKey: ['budgets'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['audit'] }),
    ]);
  }, [qc]);

  const runBatch = useMutation({
    mutationFn: () => api.enqueueBatchMatchAudit(),
    onSuccess: (job) => {
      setBatchPollError(null);
      setBatchPollRetry(0);
      setBatchJob(job);
    },
    onError: (err: Error) => {
      setBatchPollError(err.message);
    },
  });

  useEffect(() => {
    if (!batchJob) return;
    if (batchJob.status === 'completed' || batchJob.status === 'failed') {
      return;
    }
    let cancelled = false;
    const delayMs =
      batchPollRetry === 0
        ? BATCH_POLL_INTERVAL_MS
        : Math.min(2500, 500 * 2 ** (batchPollRetry - 1));

    const timer = window.setTimeout(async () => {
      try {
        const next = await api.batchMatchAuditStatus(batchJob.jobId);
        if (cancelled) return;
        if (batchPollRetry !== 0) {
          setBatchPollRetry(0);
        }
        setBatchJob(next);
        if (next.status === 'completed') {
          await invalidateAll();
          const count = next.summary?.auditedInvoiceCount ?? next.processedCount;
          notifyToast(
            `AI 3-Way Match Audit completed across ${count} invoice${count === 1 ? '' : 's'}.`,
          );
          window.setTimeout(() => {
            setBatchJob((curr) => (curr?.jobId === next.jobId ? null : curr));
          }, 5000);
        } else if (next.status === 'failed') {
          setBatchPollError(next.error || 'Batch AI audit job failed.');
        }
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to check batch audit job status.';
        const isAuthError = /unauthorized|forbidden/i.test(message);
        if (!isAuthError && batchPollRetry < MAX_BATCH_POLL_RETRIES) {
          setBatchPollRetry((prev) => prev + 1);
          return;
        }
        setBatchPollError(message);
        setBatchPollRetry(0);
        setBatchJob(null);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [batchJob, batchPollRetry, invalidateAll, notifyToast]);

  const runSingle = useMutation({
    mutationFn: (invoiceId: string) => api.runMatchAudit(invoiceId),
    onSuccess: async (res) => {
      await invalidateAll();
      notifyToast(
        `Re-evaluated ${res.invoiceNumber}: Risk ${res.audit.riskScore}/100 (${res.audit.severity}).`,
      );
    },
  });

  const executeDecision = useMutation({
    mutationFn: ({
      invoiceId,
      action,
      note,
    }: {
      invoiceId: string;
      action: 'APPROVE' | 'HOLD' | 'DISPUTE';
      note?: string;
    }) => api.executeMatchAction(invoiceId, { action, note }),
    onSuccess: async (res, vars) => {
      setDecisionNote('');
      if (vars.action === 'DISPUTE') {
        setShowDisputeMemo(true);
      }
      await invalidateAll();
      const label =
        vars.action === 'APPROVE'
          ? 'approved for payment release'
          : vars.action === 'HOLD'
            ? 'placed on compliance hold'
            : 'flagged & vendor dispute memo generated';
      notifyToast(`Invoice ${res.invoiceNumber} ${label}.`);
    },
  });

  function exportCsv() {
    if (!items.length) return;
    const headers = [
      'Invoice Number',
      'Invoice Date',
      'Supplier',
      'Supplier Tax ID',
      'PO Number',
      'GRN Count',
      'PO Total (IDR)',
      'Invoiced Total (IDR)',
      'Fair Payable (IDR)',
      'Prevented Overbilling (IDR)',
      'Match Status',
      'Risk Score',
      'Severity',
      'Recommended Action',
      'Finance Decision',
      'Anomaly Codes',
    ];
    const escapeCell = (val: unknown) => {
      const str = String(val ?? '');
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const rows = items.map((row) => [
      row.invoiceNumber,
      new Date(row.invoiceDate).toISOString().slice(0, 10),
      row.vendor.legalName,
      row.vendor.taxId ?? 'UNVERIFIED',
      row.purchaseOrder.number,
      row.goodsReceipts?.length ?? 0,
      Math.round(row.purchaseOrder.totalCents / 100),
      Math.round(row.totalCents / 100),
      Math.round(row.audit.fairPayableTotalCents / 100),
      Math.round(row.audit.preventedOverbillingCents / 100),
      row.audit.matchStatus,
      row.audit.riskScore,
      row.audit.severity,
      row.audit.recommendedAction,
      row.audit.decisionAction ?? 'PENDING',
      (row.audit.anomalies ?? []).map((a: any) => a.code).join(' | '),
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map(escapeCell).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `procureflow-3way-match-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    notifyToast('Exported 3-way match audit report (CSV).');
  }

  async function copyDisputeMemo(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notifyToast('Vendor dispute memo copied to clipboard.');
    } catch {
      notifyToast('Dispute memo ready below for manual copy.');
    }
  }

  const canRun = canRunMatchAudit(user?.role);
  const canDecide = canDecideMatchAudit(user?.role);
  const kpis = overview.data?.kpis ?? {
    totalAuditedSpendCents: 0,
    auditedInvoiceCount: 0,
    matchedCount: 0,
    matchRatePct: 100,
    flaggedAnomalyCount: 0,
    totalAnomalyFlags: 0,
    preventedOverbillingCents: 0,
    highCriticalCount: 0,
  };

  const batchActive =
    runBatch.isPending ||
    batchJob?.status === 'queued' ||
    batchJob?.status === 'processing';
  const activeAiEngine =
    overview.data?.aiEngine?.activeEngine ?? 'deterministic-engine';

  const allErrors = [
    overview.error,
    detail.error,
    runSingle.error,
    executeDecision.error,
    ...(batchPollError ? [new Error(batchPollError)] : []),
  ].filter(Boolean) as Error[];

  return (
    <div className="max-w-[1440px]">
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[90] flex items-center gap-2.5 rounded-[10px] border border-[#E2E8F0] bg-white px-4 py-2.5 text-[12.5px] font-medium text-[#0F172A] shadow-lg print:hidden"
        >
          <CheckIcon size={14} className="text-[#2563EB]" />
          <span>{toast}</span>
        </div>
      ) : null}

      <InvoiceOcrModal
        open={ocrOpen}
        onClose={() => setOcrOpen(false)}
        onSaved={async (invoiceId, invoiceNumber) => {
          await invalidateAll();
          setSelectedInvoiceId(invoiceId);
          setShowDisputeMemo(false);
          notifyToast(`Extracted invoice ${invoiceNumber} saved & audited.`);
        }}
      />

      <PageHeader
        eyebrow="Finance & Governance · Automated AP Control"
        title="AI 3-Way Match & Anomaly Audit"
        description="Reconcile Purchase Orders, Goods Receipts (GRNs), and Supplier Invoices across line quantities, unit pricing tolerances, duplicate billing, split-PO limits, and vendor compliance."
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!items.length}
              className="pf-btn"
            >
              <DownloadIcon size={13} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!items.length}
              className="pf-btn"
            >
              <PrinterIcon size={13} />
              <span>Print report</span>
            </button>
            {canRun ? (
              <>
                <button
                  type="button"
                  onClick={() => setOcrOpen(true)}
                  className="pf-btn"
                >
                  <UploadIcon size={13} />
                  <span>Upload Invoice (AI OCR)</span>
                </button>
                <button
                  type="button"
                  onClick={() => runBatch.mutate()}
                  disabled={batchActive || !items.length}
                  className="pf-btn pf-btn-primary"
                >
                  <SparklesAuditIcon size={13} className="text-[#DBEAFE]" />
                  <span>
                    {batchActive ? 'Auditing queue…' : 'Run AI Audit'}
                  </span>
                </button>
              </>
            ) : null}
          </div>
        }
      />

      {batchJob ? (
        <div
          role="status"
          aria-live="polite"
          className="pf-panel mb-4 px-4 py-3 print:hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-2">
              <StatusBadge value={batchJob.status} />
              <span className="font-semibold text-[#0F172A]">
                {batchJob.status === 'completed'
                  ? `Batch audit finished (${batchJob.processedCount} invoices)`
                  : batchJob.status === 'failed'
                    ? 'Batch audit failed'
                    : batchJob.totalCount > 0
                      ? `Auditing ${batchJob.processedCount} of ${batchJob.totalCount} invoices…`
                      : 'Queued batch AI audit job…'}
              </span>
              <span className="pf-mono rounded-[5px] border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                {batchJob.mode === 'bullmq-redis'
                  ? 'BullMQ · Redis'
                  : 'Async Queue'}
              </span>
            </div>
            <span className="pf-num text-[12px] font-semibold text-[#2563EB]">
              {batchJob.progress}%
            </span>
          </div>
          <div className="pf-progress mt-2">
            <span style={{ width: `${Math.max(4, batchJob.progress)}%` }} />
          </div>
        </div>
      ) : null}

      {allErrors.map((err, idx) => (
        <div key={`${err.message}-${idx}`} className="mb-4">
          <ErrorNotice message={err.message} />
        </div>
      ))}

      {/* Compact 4-Cell Financial Metric Ledger Strip */}
      <section className="pf-metric-strip pf-metric-strip-4 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Total audited spend</div>
          <div className="pf-metric-value">
            {formatCurrency(kpis.totalAuditedSpendCents)}
          </div>
          <div className="pf-metric-note">
            Across {kpis.auditedInvoiceCount} supplier invoices
          </div>
        </div>

        <div className="pf-metric-cell">
          <div className="pf-metric-label">3-Way match rate</div>
          <div className="pf-metric-value">{kpis.matchRatePct}%</div>
          <div className="pf-metric-note">
            {kpis.matchedCount} of {kpis.auditedInvoiceCount} verified clean
          </div>
        </div>

        <div className="pf-metric-cell">
          <div className="pf-metric-label">Flagged anomalies</div>
          <div className="pf-metric-value text-[#DC2626]">
            {kpis.flaggedAnomalyCount}
          </div>
          <div className="pf-metric-note">
            {kpis.totalAnomalyFlags} risk flags · {kpis.highCriticalCount}{' '}
            High/Critical
          </div>
        </div>

        <div className="pf-metric-cell border-t-2 border-t-[#2563EB] bg-[#F5F9FF]/75 lg:border-t-2">
          <div className="pf-metric-label text-[#1D4ED8]">
            Prevented overbilling
          </div>
          <div className="pf-metric-value text-[#1D4ED8]">
            {formatCurrency(kpis.preventedOverbillingCents)}
          </div>
          <div className="pf-metric-note text-[#475569]">
            Blocked price, qty &amp; duplicate leakage
          </div>
        </div>
      </section>

      {overview.isLoading ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_344px]">
          <div className="pf-panel space-y-3 p-5">
            <div className="pf-skeleton h-8 w-64 rounded" />
            <div className="pf-skeleton h-12 w-full rounded" />
            <div className="pf-skeleton h-12 w-full rounded" />
            <div className="pf-skeleton h-12 w-full rounded" />
          </div>
          <div className="pf-panel space-y-3 p-5">
            <div className="pf-skeleton h-6 w-40 rounded" />
            <div className="pf-skeleton h-20 w-full rounded" />
            <div className="pf-skeleton h-28 w-full rounded" />
          </div>
        </div>
      ) : !items.length ? (
        <div className="pf-panel p-6">
          <EmptyNotice>
            No supplier invoices exist in this workspace yet. Submit an invoice
            from{' '}
            <Link href="/invoices" className="pf-link underline">
              Invoices
            </Link>{' '}
            to run automated 3-way matching.
          </EmptyNotice>
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_344px]">
          {/* Left Column: Invoice Audit Queue + 3-Way Reconciliation Matrix + Audit Trail */}
          <div className="min-w-0 space-y-5">
            <section className="pf-panel overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-[#EEF2F6] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between print:hidden">
                <div
                  className="inline-flex flex-wrap items-center gap-1 rounded-[9px] border border-[#E2E8F0] bg-[#F1F5F9] p-1"
                  role="tablist"
                  aria-label="Filter 3-way match results"
                >
                  {(
                    [
                      ['ALL', `All (${items.length})`],
                      ['ANOMALIES', `Exceptions (${kpis.flaggedAnomalyCount})`],
                      [
                        'HIGH_CRITICAL',
                        `High / Critical (${kpis.highCriticalCount})`,
                      ],
                      ['MATCHED', `Matched (${kpis.matchedCount})`],
                    ] as Array<[FilterTab, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={filter === key}
                      onClick={() => setFilter(key)}
                      className={`pf-num rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
                        filter === key
                          ? 'bg-white text-[#0F172A] shadow-sm ring-1 ring-[#E2E8F0]'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="relative w-full sm:w-[230px]">
                  <SearchIcon
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                  />
                  <input
                    className="pf-input !py-1.5 pl-8 text-[12.5px]"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter invoice, PO, vendor…"
                    aria-label="Filter audited invoices"
                  />
                </label>
              </div>

              {!filteredItems.length ? (
                <div className="p-5">
                  <EmptyNotice>
                    No audited invoices match the selected filter.
                  </EmptyNotice>
                </div>
              ) : (
                <Table className="rounded-none border-0">
                  <thead>
                    <tr>
                      <Th className="!px-3">Invoice / PO</Th>
                      <Th className="!px-2.5 min-w-[120px]">Supplier</Th>
                      <Th className="!px-2.5 text-right">Invoiced</Th>
                      <Th className="!px-2.5 text-right">Overbill Δ</Th>
                      <Th className="!px-2.5">Status</Th>
                      <Th className="!px-3 text-right">Risk</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((row) => {
                      const isSelected = row.invoiceId === activeId;
                      const risk = row.audit.riskScore as number;
                      const overbill =
                        row.audit.preventedOverbillingCents as number;
                      return (
                        <tr
                          key={row.invoiceId}
                          onClick={() => {
                            setSelectedInvoiceId(row.invoiceId);
                            setShowDisputeMemo(false);
                          }}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#EFF6FF]/65 shadow-[inset_3px_0_0_#2563EB]'
                              : ''
                          }`}
                        >
                          <Td className="!px-3 !py-2.5">
                            <div className="pf-mono whitespace-nowrap text-[12px] font-semibold text-[#0F172A]">
                              {row.invoiceNumber}
                            </div>
                            <div className="pf-mono mt-0.5 whitespace-nowrap text-[11px] text-[#64748B]">
                              {row.purchaseOrder.number} ·{' '}
                              {row.goodsReceipts?.length ?? 0} GRN
                            </div>
                          </Td>
                          <Td className="!px-2.5 !py-2.5">
                            <div className="text-[12.5px] font-medium text-[#0F172A]">
                              {row.vendor.displayName}
                            </div>
                            <div className="mt-0.5 whitespace-nowrap text-[11px] text-[#64748B]">
                              {row.vendor.taxId
                                ? 'Tax ID verified'
                                : 'Tax ID unverified'}
                            </div>
                          </Td>
                          <Td className="pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[12px] font-medium text-[#0F172A]">
                            {formatCurrency(row.totalCents)}
                          </Td>
                          <Td
                            className={`pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[12px] font-semibold ${
                              overbill > 0
                                ? 'text-[#DC2626]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {overbill > 0
                              ? `+${formatCurrency(overbill)}`
                              : 'Rp 0'}
                          </Td>
                          <Td className="!px-2.5 !py-2.5">
                            <StatusBadge value={row.audit.matchStatus} />
                          </Td>
                          <Td className="pf-mono !px-3 !py-2.5 whitespace-nowrap text-right">
                            <span
                              className={`inline-flex items-center rounded-[5px] border px-1.5 py-0.5 text-[11px] font-semibold ${
                                risk >= 75
                                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                  : risk >= 45
                                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                                    : risk >= 20
                                      ? 'border-[#E2E8F0] bg-[#F1F5F9] text-[#334155]'
                                      : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                              }`}
                            >
                              {risk}/100
                            </span>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}
            </section>

            {/* Side-by-Side 3-Way Match Matrix */}
            {selected ? (
              <section className="pf-panel overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-4">
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium text-[#64748B]">
                      Side-by-side 3-way reconciliation
                    </div>
                    <h2 className="pf-mono mt-1 break-all text-[15px] font-semibold tracking-[-0.015em] text-[#0F172A]">
                      {selected.purchaseOrder.number} ↔{' '}
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : 'No GRN'}{' '}
                      ↔ {selected.invoiceNumber}
                    </h2>
                    <p className="pf-num mt-1 text-[12px] text-[#64748B]">
                      Tolerance rules: &gt;
                      {selected.audit.priceToleranceWarnPct}% price warning ·
                      &gt;{selected.audit.priceToleranceCritPct}% critical
                      variance
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={selected.invoiceStatus} />
                    <Link
                      href={`/orders/${selected.purchaseOrder.id}`}
                      className="pf-btn pf-btn-sm shrink-0 print:hidden"
                    >
                      <span>View PO</span>
                      <ArrowUpRightIcon size={12} />
                    </Link>
                  </div>
                </div>

                {/* 3 Document Comparison Strip */}
                <div className="grid border-b border-[#EEF2F6] bg-[#F8FAFC] sm:grid-cols-3">
                  <div className="border-b border-[#EEF2F6] p-4 sm:border-b-0 sm:border-r">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">01 · Purchase Order</span>
                      <StatusBadge value={selected.purchaseOrder.status} />
                    </div>
                    <div className="pf-mono mt-2 text-[13px] font-semibold text-[#0F172A]">
                      {selected.purchaseOrder.number}
                    </div>
                    <div className="pf-num mt-0.5 text-[14px] font-semibold text-[#0F172A]">
                      {formatCurrency(selected.purchaseOrder.totalCents)}
                    </div>
                    <div className="mt-1 text-[11.5px] text-[#64748B]">
                      Approver:{' '}
                      {selected.purchaseOrder.approvedBy?.name ?? 'Unrecorded'}
                    </div>
                  </div>

                  <div className="border-b border-[#EEF2F6] p-4 sm:border-b-0 sm:border-r">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">02 · Goods Receipt</span>
                      <span className="pf-num rounded-[5px] border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#475569]">
                        {selected.goodsReceipts?.length ?? 0} GRN
                      </span>
                    </div>
                    <div className="pf-mono mt-2 truncate text-[13px] font-semibold text-[#0F172A]">
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : 'Pending delivery receipt'}
                    </div>
                    <div className="pf-num mt-0.5 text-[14px] font-semibold text-[#0F172A]">
                      {(selected.audit.lineMatrix ?? []).reduce(
                        (s: number, l: any) => s + Number(l.receivedQty),
                        0,
                      )}{' '}
                      units verified
                    </div>
                    <div className="pf-num mt-1 text-[11.5px] text-[#64748B]">
                      Fair payable:{' '}
                      {formatCurrency(selected.audit.fairPayableTotalCents)}
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">03 · Vendor Invoice</span>
                      <StatusBadge value={selected.audit.matchStatus} />
                    </div>
                    <div className="pf-mono mt-2 text-[13px] font-semibold text-[#0F172A]">
                      {selected.invoiceNumber}
                    </div>
                    <div className="pf-num mt-0.5 text-[14px] font-semibold text-[#0F172A]">
                      {formatCurrency(selected.totalCents)}
                    </div>
                    <div className="pf-num mt-1 text-[11.5px] text-[#64748B]">
                      {formatDate(selected.invoiceDate)} · Tax{' '}
                      {formatCurrency(selected.taxCents)}
                    </div>
                  </div>
                </div>

                {/* Line-Item 3-Way Matrix Table */}
                <Table className="rounded-none border-0">
                  <thead>
                    <tr>
                      <Th className="!px-3 min-w-[140px]">Line item</Th>
                      <Th className="!px-2 text-right">PO</Th>
                      <Th className="!px-2 text-right">GRN</Th>
                      <Th className="!px-2 text-right">Inv (Δ)</Th>
                      <Th className="!px-2.5 text-right">PO price</Th>
                      <Th className="!px-2.5 text-right">Inv price (Δ%)</Th>
                      <Th className="!px-2.5 text-right">Overbill Δ</Th>
                      <Th className="!px-3">Check</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selected.audit.lineMatrix ?? []).map((line: any) => {
                      const qtyMismatch = line.qtyDeltaVsReceived > 1e-6;
                      const priceCrit =
                        line.unitPriceVariancePct >
                        selected.audit.priceToleranceCritPct;
                      const priceWarn =
                        !priceCrit &&
                        line.unitPriceVariancePct >
                          selected.audit.priceToleranceWarnPct;
                      return (
                        <tr key={line.invoiceItemId}>
                          <Td className="!px-3 !py-2.5">
                            <div className="text-[12.5px] font-semibold text-[#0F172A]">
                              {line.description}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64748B]">
                              Unit: {line.unit}
                              {line.previouslyInvoicedQty > 0
                                ? ` · Prior billed: ${line.previouslyInvoicedQty}`
                                : ''}
                            </div>
                          </Td>
                          <Td className="pf-num !px-2 !py-2.5 whitespace-nowrap text-right text-[12.5px] text-[#475569]">
                            {line.orderedQty}
                          </Td>
                          <Td className="pf-num !px-2 !py-2.5 whitespace-nowrap text-right text-[12.5px] text-[#475569]">
                            {line.receivedQty}
                          </Td>
                          <Td
                            className={`pf-num !px-2 !py-2.5 whitespace-nowrap text-right text-[12.5px] font-semibold ${
                              qtyMismatch
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : 'text-[#0F172A]'
                            }`}
                          >
                            {line.invoicedQty}
                            {qtyMismatch ? (
                              <span className="ml-1 text-[11px] font-semibold text-[#DC2626]">
                                (+{line.qtyDeltaVsReceived})
                              </span>
                            ) : null}
                          </Td>
                          <Td className="pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[12.5px] text-[#475569]">
                            {formatCurrency(line.poUnitPriceCents)}
                          </Td>
                          <Td
                            className={`pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[12.5px] font-semibold ${
                              priceCrit
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : priceWarn
                                  ? 'bg-[#FFFBEB] text-[#B45309]'
                                  : 'text-[#0F172A]'
                            }`}
                          >
                            {formatCurrency(line.invoiceUnitPriceCents)}
                            {Math.abs(line.unitPriceVariancePct) > 0.01 ? (
                              <span
                                className={`ml-1 text-[11px] font-semibold ${
                                  priceCrit
                                    ? 'text-[#DC2626]'
                                    : priceWarn
                                      ? 'text-[#B45309]'
                                      : 'text-[#64748B]'
                                }`}
                              >
                                ({line.unitPriceVariancePct > 0 ? '+' : ''}
                                {line.unitPriceVariancePct}%)
                              </span>
                            ) : null}
                          </Td>
                          <Td
                            className={`pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[12.5px] font-semibold ${
                              line.overbillingCents > 0
                                ? 'text-[#DC2626]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {line.overbillingCents > 0
                              ? `+${formatCurrency(line.overbillingCents)}`
                              : 'Rp 0'}
                          </Td>
                          <Td className="!px-3 !py-2.5">
                            <StatusBadge value={line.lineStatus} />
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </section>
            ) : null}

            {/* Immutable Audit Trail */}
            {selected ? (
              <section className="pf-panel p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="pf-card-title">Immutable audit trail</h3>
                    <p className="pf-card-subtitle">
                      Append-only PO &amp; invoice ledger events for{' '}
                      <span className="pf-mono">{selected.invoiceNumber}</span>
                    </p>
                  </div>
                  <ShieldIcon size={15} className="text-[#64748B]" />
                </div>

                {!detail.data?.auditTrail?.length ? (
                  <p className="mt-3 text-[12px] text-[#64748B]">
                    No ledger mutations recorded for this document pair yet.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {detail.data.auditTrail.slice(0, 8).map((entry: any) => (
                      <div
                        key={entry.id}
                        className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="pf-mono truncate text-[11px] font-semibold text-[#0F172A]">
                            {entry.action}
                          </span>
                          <span className="pf-num shrink-0 whitespace-nowrap text-[11px] text-[#64748B]">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#475569]">
                          {entry.actor
                            ? `${entry.actor.name} (${entry.actor.role})`
                            : 'System control'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : null}
          </div>

          {/* Right Column: Risk Inspector, Decision Controls & Audit Copilot */}
          {selected ? (
            <aside className="min-w-0 space-y-4">
              <section className="pf-panel p-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] pb-4">
                  <div className="min-w-0">
                    <div className="pf-mono text-[11.5px] font-semibold text-[#64748B]">
                      {selected.invoiceNumber}
                    </div>
                    <div className="mt-0.5 text-[15px] font-semibold leading-snug text-[#0F172A]">
                      {selected.vendor.displayName}
                    </div>
                  </div>
                  {canRun ? (
                    <button
                      type="button"
                      onClick={() => runSingle.mutate(selected.invoiceId)}
                      disabled={runSingle.isPending}
                      className="pf-btn pf-btn-sm shrink-0 print:hidden"
                    >
                      <SparklesAuditIcon size={12} />
                      <span>
                        {runSingle.isPending ? 'Scanning…' : 'Re-audit'}
                      </span>
                    </button>
                  ) : null}
                </div>

                <div className="mt-4">
                  <RiskMeter
                    score={selected.audit.riskScore}
                    severity={selected.audit.severity}
                  />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div>
                    <div className="pf-label">Recommendation</div>
                    <div className="mt-1.5">
                      <StatusBadge value={selected.audit.recommendedAction} />
                    </div>
                  </div>
                  <div>
                    <div className="pf-label">Overbilling exposure</div>
                    <div className="pf-num mt-1.5 text-[14px] font-semibold text-[#0F172A]">
                      {formatCurrency(
                        selected.audit.preventedOverbillingCents,
                      )}
                    </div>
                  </div>
                </div>

                {/* AI Executive Narrative */}
                <div className="mt-4 rounded-[9px] border border-[#E2E8F0] bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#475569]">
                      Audit summary
                    </span>
                    <span className="pf-mono shrink-0 whitespace-nowrap rounded-[5px] border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                      {selected.audit.aiSource || activeAiEngine}
                    </span>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-[1.55] text-[#334155]">
                    {selected.audit.aiSummary}
                  </p>
                  <details className="mt-2.5 border-t border-[#EEF2F6] pt-2">
                    <summary className="cursor-pointer text-[12px] font-medium text-[#0F172A] hover:text-[#2563EB]">
                      Root-cause &amp; compliance breakdown
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-[11.5px] leading-[1.55] text-[#475569]">
                      {selected.audit.aiRootCause}
                    </pre>
                  </details>
                </div>

                {/* Itemized Anomaly Flags */}
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <span className="pf-label">
                      Anomaly flags ({selected.audit.anomalies?.length ?? 0})
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {selected.vendor.bankAccountVerified === false
                        ? 'Bank unverified'
                        : 'Bank verified'}
                    </span>
                  </div>

                  {!selected.audit.anomalies?.length ? (
                    <div className="mt-2 rounded-[9px] border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-[12px] text-[#166534]">
                      Zero anomalies detected across quantity, unit price, tax,
                      duplicate billing, split-PO, and vendor compliance rules.
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {selected.audit.anomalies.map(
                        (flag: any, idx: number) => (
                          <div
                            key={`${flag.code}-${idx}`}
                            className={`rounded-[9px] border border-[#E2E8F0] border-l-2 bg-[#F8FAFC] p-3 ${
                              flag.severity === 'CRITICAL' ||
                              flag.severity === 'HIGH'
                                ? 'border-l-[#DC2626]'
                                : 'border-l-[#D97706]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="pf-mono text-[11px] font-semibold text-[#0F172A]">
                                {flag.code}
                              </span>
                              <StatusBadge value={flag.severity} />
                            </div>
                            <div className="mt-1 text-[12.5px] font-semibold text-[#0F172A]">
                              {flag.title}
                            </div>
                            <p className="mt-1 text-[11.5px] leading-[1.45] text-[#475569]">
                              {flag.detail}
                            </p>
                            {flag.financialImpactCents > 0 ? (
                              <div className="pf-num mt-1.5 text-[11.5px] font-semibold text-[#DC2626]">
                                Disputed exposure:{' '}
                                {formatCurrency(flag.financialImpactCents)}
                              </div>
                            ) : null}
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>

                {/* Finance Control Decisions */}
                <div className="mt-5 border-t border-[#EEF2F6] pt-4 print:hidden">
                  <div className="flex items-center justify-between">
                    <span className="pf-label">Finance control decision</span>
                    {selected.audit.decisionAction ? (
                      <StatusBadge value={selected.audit.decisionAction} />
                    ) : null}
                  </div>

                  {canDecide ? (
                    <>
                      <textarea
                        className="pf-input mt-2.5 min-h-[60px] resize-y text-[12px]"
                        value={decisionNote}
                        onChange={(e) => setDecisionNote(e.target.value)}
                        placeholder="Optional audit note or override justification…"
                      />
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={
                            executeDecision.isPending ||
                            selected.invoiceStatus === 'APPROVED'
                          }
                          onClick={() =>
                            executeDecision.mutate({
                              invoiceId: selected.invoiceId,
                              action: 'APPROVE',
                              note: decisionNote,
                            })
                          }
                          className="pf-btn pf-btn-primary w-full"
                        >
                          <CheckIcon size={13} />
                          <span>Approve</span>
                        </button>

                        <button
                          type="button"
                          disabled={
                            executeDecision.isPending ||
                            selected.invoiceStatus === 'APPROVED'
                          }
                          onClick={() =>
                            executeDecision.mutate({
                              invoiceId: selected.invoiceId,
                              action: 'HOLD',
                              note: decisionNote,
                            })
                          }
                          className="pf-btn w-full"
                        >
                          <ClockIcon size={13} />
                          <span>Hold</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={
                          executeDecision.isPending ||
                          selected.invoiceStatus === 'APPROVED'
                        }
                        onClick={() =>
                          executeDecision.mutate({
                            invoiceId: selected.invoiceId,
                            action: 'DISPUTE',
                            note: decisionNote,
                          })
                        }
                        className="pf-btn pf-btn-danger mt-2 w-full"
                      >
                        <AlertTriangleIcon size={13} />
                        <span>Flag &amp; Generate Dispute Note</span>
                      </button>
                    </>
                  ) : (
                    <div className="mt-2.5 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[12px] text-[#475569]">
                      Viewing as{' '}
                      <strong className="text-[#0F172A]">
                        {ROLE_LABELS[(user?.role as AppRole) ?? 'PROCUREMENT']}
                      </strong>
                      . Payment approval, hold, and formal dispute execution are
                      restricted to Finance and Administrator roles.
                    </div>
                  )}

                  {/* Draft Vendor Dispute Memo */}
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setShowDisputeMemo((v) => !v)}
                      className="text-[12px] font-medium text-[#0F172A] hover:text-[#2563EB]"
                    >
                      {showDisputeMemo
                        ? 'Hide draft vendor dispute memo'
                        : 'Preview draft vendor dispute memo →'}
                    </button>

                    {showDisputeMemo ? (
                      <div className="mt-2 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <div className="flex items-center justify-between gap-2 pb-2">
                          <span className="pf-label">
                            Draft vendor dispute notice
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyDisputeMemo(selected.audit.aiDisputeDraft)
                            }
                            className="pf-btn pf-btn-sm"
                          >
                            <CopyIcon size={12} />
                            <span>Copy</span>
                          </button>
                        </div>
                        <pre className="pf-mono max-h-[240px] overflow-y-auto whitespace-pre-wrap text-[11px] leading-[1.55] text-[#334155]">
                          {selected.audit.aiDisputeDraft}
                        </pre>
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>

              <AuditCopilotPanel
                key={selected.invoiceId}
                invoiceId={selected.invoiceId}
                invoiceNumber={selected.invoiceNumber}
                defaultEngine={selected.audit.aiSource || activeAiEngine}
                onCopied={notifyToast}
              />
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
