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
  LayersMatchIcon,
  PrinterIcon,
  SearchIcon,
  ShieldIcon,
  SparklesAuditIcon,
  UploadIcon,
  WalletIcon,
} from '../../../components/icons';

type FilterTab = 'ALL' | 'ANOMALIES' | 'HIGH_CRITICAL' | 'MATCHED';

const BATCH_POLL_INTERVAL_MS = 400;
const MAX_BATCH_POLL_RETRIES = 5;

function RiskGauge({
  score,
  severity,
}: {
  score: number;
  severity: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 38;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    severity === 'CRITICAL'
      ? '#b91c1c'
      : severity === 'HIGH'
        ? '#dc2626'
        : severity === 'MEDIUM'
          ? '#b45309'
          : '#0f766e';

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[58px] w-[96px] shrink-0">
        <svg
          viewBox="0 0 96 56"
          className="h-full w-full overflow-visible"
          aria-label={`Risk score ${clamped} out of 100`}
        >
          <path
            d="M 10 48 A 38 38 0 0 1 86 48"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 10 48 A 38 38 0 0 1 86 48"
            fill="none"
            stroke={strokeColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <span className="pf-num text-[19px] font-bold tracking-[-0.03em] text-slate-900">
            {clamped}
          </span>
          <span className="pf-num text-[10px] font-semibold text-slate-400">
            /100
          </span>
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge value={severity} />
        </div>
        <div className="mt-1.5 text-[11px] font-medium text-slate-600">
          {clamped >= 75
            ? 'Critical overbilling / duplicate exposure'
            : clamped >= 45
              ? 'Material variance requires intervention'
              : clamped >= 20
                ? 'Moderate tolerance or compliance exception'
                : 'Verified within 3-way control thresholds'}
        </div>
      </div>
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

  // Auto-select invoice from ?invoice=<id> query param or highest-risk anomaly first
  useEffect(() => {
    if (!items.length) return;
    if (!initialQueryApplied.current && typeof window !== 'undefined') {
      initialQueryApplied.current = true;
      const fromUrl = new URLSearchParams(window.location.search).get('invoice');
      if (fromUrl && items.some((it) => it.invoiceId === fromUrl)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedInvoiceId(fromUrl);
        return;
      }
    }
    if (
      selectedInvoiceId &&
      items.some((it) => it.invoiceId === selectedInvoiceId)
    ) {
      return;
    }
    const sorted = [...items].sort((a, b) => {
      const riskDiff = (b.audit?.riskScore ?? 0) - (a.audit?.riskScore ?? 0);
      if (riskDiff !== 0) return riskDiff;
      return (
        (b.audit?.preventedOverbillingCents ?? 0) -
        (a.audit?.preventedOverbillingCents ?? 0)
      );
    });
    setSelectedInvoiceId(sorted[0].invoiceId);
  }, [items, selectedInvoiceId]);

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

  const activeId =
    selectedInvoiceId &&
    items.some((row) => row.invoiceId === selectedInvoiceId)
      ? selectedInvoiceId
      : (filteredItems[0]?.invoiceId ?? items[0]?.invoiceId ?? '');

  const detail = useQuery({
    queryKey: ['match-audit-detail', activeId],
    queryFn: () => api.matchAuditDetail(activeId),
    enabled: Boolean(activeId),
  });

  const selected = useMemo(
    () =>
      detail.data ??
      items.find((row) => row.invoiceId === activeId) ??
      null,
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
          className="fixed bottom-5 right-5 z-[90] flex items-center gap-2.5 rounded-[10px] border border-slate-800 bg-slate-900 px-4 py-2.5 text-[12px] font-medium text-white print:hidden"
        >
          <CheckIcon size={14} className="text-emerald-400" />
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
        eyebrow="Finance & Governance / Automated AP Control"
        title="AI 3-Way Match & Anomaly Audit"
        description="Reconcile Purchase Orders, Goods Receipts (GRNs), and Supplier Invoices across line quantities, unit pricing tolerances, duplicate submissions, split-PO limits, and vendor compliance."
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!items.length}
              className="pf-btn"
            >
              <DownloadIcon size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!items.length}
              className="pf-btn"
            >
              <PrinterIcon size={14} />
              <span>Print report</span>
            </button>
            {canRun ? (
              <>
                <button
                  type="button"
                  onClick={() => setOcrOpen(true)}
                  className="pf-btn"
                >
                  <UploadIcon size={14} />
                  <span>Upload Invoice (AI OCR)</span>
                </button>
                <button
                  type="button"
                  onClick={() => runBatch.mutate()}
                  disabled={batchActive || !items.length}
                  className="pf-btn pf-btn-primary"
                >
                  <SparklesAuditIcon size={14} />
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
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-2">
              <StatusBadge value={batchJob.status} />
              <span className="font-semibold text-slate-800">
                {batchJob.status === 'completed'
                  ? `Batch audit finished (${batchJob.processedCount} invoices)`
                  : batchJob.status === 'failed'
                    ? 'Batch audit failed'
                    : batchJob.totalCount > 0
                      ? `Auditing ${batchJob.processedCount} of ${batchJob.totalCount} invoices…`
                      : 'Queued batch AI audit job…'}
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-500">
                {batchJob.mode === 'bullmq-redis'
                  ? 'BullMQ · Redis'
                  : 'Async Queue'}
              </span>
            </div>
            <span className="pf-num text-[11px] font-bold text-[#0b3b4e]">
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

      {/* KPI Summary Strip */}
      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="pf-kpi">
          <div className="pf-kpi-top">
            <span className="pf-kpi-label">Total audited spend</span>
            <span className="pf-kpi-icon">
              <WalletIcon size={15} />
            </span>
          </div>
          <div className="pf-kpi-value pf-num">
            {formatCurrency(kpis.totalAuditedSpendCents)}
          </div>
          <div className="pf-kpi-note pf-num">
            Across {kpis.auditedInvoiceCount} supplier invoices
          </div>
        </div>

        <div className="pf-kpi">
          <div className="pf-kpi-top">
            <span className="pf-kpi-label">3-Way match rate</span>
            <span className="pf-kpi-icon">
              <LayersMatchIcon size={15} />
            </span>
          </div>
          <div className="pf-kpi-value pf-num">{kpis.matchRatePct}%</div>
          <div className="pf-kpi-note pf-num">
            {kpis.matchedCount} of {kpis.auditedInvoiceCount} verified clean
          </div>
        </div>

        <div className="pf-kpi">
          <div className="pf-kpi-top">
            <span className="pf-kpi-label">Flagged anomalies</span>
            <span className="pf-kpi-icon text-red-700">
              <AlertTriangleIcon size={15} />
            </span>
          </div>
          <div className="pf-kpi-value pf-num text-red-700">
            {kpis.flaggedAnomalyCount}
          </div>
          <div className="pf-kpi-note pf-num">
            {kpis.totalAnomalyFlags} risk flags · {kpis.highCriticalCount}{' '}
            High/Critical
          </div>
        </div>

        <div className="pf-kpi border-emerald-200/80 bg-emerald-50/35">
          <div className="pf-kpi-top">
            <span className="pf-kpi-label text-emerald-900">
              Prevented overbilling
            </span>
            <span className="pf-kpi-icon bg-emerald-100/80 text-emerald-800">
              <ShieldIcon size={15} />
            </span>
          </div>
          <div className="pf-kpi-value pf-num text-emerald-800">
            {formatCurrency(kpis.preventedOverbillingCents)}
          </div>
          <div className="pf-kpi-note text-emerald-800/80">
            Blocked price, qty & duplicate leakage
          </div>
        </div>
      </section>

      {overview.isLoading ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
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
            <Link href="/invoices" className="pf-link">
              Invoices
            </Link>{' '}
            to run automated 3-way matching.
          </EmptyNotice>
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          {/* Left Column: Invoice Audit Register + Side-by-Side 3-Way Match Matrix */}
          <div className="min-w-0 space-y-5">
            {/* Filter & Register Card */}
            <section className="pf-panel overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="tablist"
                  aria-label="Filter 3-way match results"
                >
                  {(
                    [
                      ['ALL', `All (${items.length})`],
                      [
                        'ANOMALIES',
                        `Exceptions (${kpis.flaggedAnomalyCount})`,
                      ],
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
                      className={`pf-num rounded-[7px] border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        filter === key
                          ? 'border-[#0b3b4e] bg-[#0b3b4e] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="relative w-full sm:w-[240px]">
                  <SearchIcon
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    className="pf-input pl-8 text-[12px]"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter invoice, PO, vendor…"
                    aria-label="Filter audited invoices"
                  />
                </label>
              </div>

              {!filteredItems.length ? (
                <div className="p-6">
                  <EmptyNotice>
                    No audited invoices match the selected filter.
                  </EmptyNotice>
                </div>
              ) : (
                <Table className="rounded-none border-0">
                  <thead>
                    <tr>
                      <Th className="!px-3">Invoice / PO</Th>
                      <Th className="!px-2.5">Supplier</Th>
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
                              ? 'bg-[#edf5f7]'
                              : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <Td className="!px-3 !py-2.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isSelected
                                    ? 'bg-[#0b3b4e]'
                                    : 'bg-transparent'
                                }`}
                              />
                              <div>
                                <div className="whitespace-nowrap text-[11.5px] font-semibold text-slate-900">
                                  {row.invoiceNumber}
                                </div>
                                <div className="mt-0.5 whitespace-nowrap text-[10px] text-slate-500">
                                  {row.purchaseOrder.number} ·{' '}
                                  {row.goodsReceipts?.length ?? 0} GRN
                                </div>
                              </div>
                            </div>
                          </Td>
                          <Td className="!px-2.5 !py-2.5">
                            <div className="text-[11.5px] font-medium text-slate-800">
                              {row.vendor.displayName}
                            </div>
                            <div className="mt-0.5 whitespace-nowrap text-[10px] text-slate-500">
                              {row.vendor.taxId
                                ? 'Tax ID verified'
                                : 'Tax ID unverified'}
                            </div>
                          </Td>
                          <Td className="pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[11.5px] font-semibold text-slate-900">
                            {formatCurrency(row.totalCents)}
                          </Td>
                          <Td
                            className={`pf-num !px-2.5 !py-2.5 whitespace-nowrap text-right text-[11.5px] font-semibold ${
                              overbill > 0
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {overbill > 0
                              ? `+${formatCurrency(overbill)}`
                              : 'Rp 0'}
                          </Td>
                          <Td className="!px-2.5 !py-2.5">
                            <StatusBadge value={row.audit.matchStatus} />
                          </Td>
                          <Td className="pf-num !px-3 !py-2.5 whitespace-nowrap text-right">
                            <span
                              className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[10.5px] font-bold ${
                                risk >= 75
                                  ? 'border-red-200 bg-red-50 text-red-800'
                                  : risk >= 45
                                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                                    : risk >= 20
                                      ? 'border-slate-200 bg-slate-100 text-slate-700'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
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
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 p-5">
                  <div>
                    <div className="pf-eyebrow">
                      Side-by-side 3-way reconciliation
                    </div>
                    <h2 className="mt-1 text-[16px] font-bold tracking-[-0.02em] text-slate-900">
                      {selected.purchaseOrder.number} ↔{' '}
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : 'No GRN'}{' '}
                      ↔ {selected.invoiceNumber}
                    </h2>
                    <p className="mt-1 text-[11.5px] text-slate-500">
                      Tolerance thresholds: &gt;
                      {selected.audit.priceToleranceWarnPct}% price warning ·
                      &gt;{selected.audit.priceToleranceCritPct}% critical
                      variance
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={selected.invoiceStatus} />
                    <Link
                      href={`/orders/${selected.purchaseOrder.id}`}
                      className="pf-btn shrink-0 whitespace-nowrap text-[11px] print:hidden"
                    >
                      <span>View PO</span>
                      <ArrowUpRightIcon size={13} />
                    </Link>
                  </div>
                </div>

                {/* 3 Document Comparison Strip */}
                <div className="grid gap-3 border-b border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-3">
                  <div className="rounded-[9px] border border-slate-200/90 bg-white p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                        1 · Purchase Order
                      </span>
                      <StatusBadge value={selected.purchaseOrder.status} />
                    </div>
                    <div className="mt-1.5 text-[13px] font-bold text-slate-900">
                      {selected.purchaseOrder.number}
                    </div>
                    <div className="pf-num mt-1 text-[13px] font-semibold text-slate-700">
                      {formatCurrency(selected.purchaseOrder.totalCents)}
                    </div>
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      Approver:{' '}
                      {selected.purchaseOrder.approvedBy?.name ?? 'Unrecorded'}
                    </div>
                  </div>

                  <div className="rounded-[9px] border border-slate-200/90 bg-white p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                        2 · Goods Receipt (GRN)
                      </span>
                      <span className="pf-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {selected.goodsReceipts?.length ?? 0} receipt(s)
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-[13px] font-bold text-slate-900">
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : 'Pending delivery receipt'}
                    </div>
                    <div className="pf-num mt-1 text-[13px] font-semibold text-slate-700">
                      {(selected.audit.lineMatrix ?? []).reduce(
                        (s: number, l: any) => s + Number(l.receivedQty),
                        0,
                      )}{' '}
                      units verified
                    </div>
                    <div className="pf-num mt-1 text-[10.5px] text-slate-500">
                      Fair payable:{' '}
                      {formatCurrency(selected.audit.fairPayableTotalCents)}
                    </div>
                  </div>

                  <div className="rounded-[9px] border border-slate-200/90 bg-white p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                        3 · Vendor Invoice
                      </span>
                      <StatusBadge value={selected.audit.matchStatus} />
                    </div>
                    <div className="mt-1.5 text-[13px] font-bold text-slate-900">
                      {selected.invoiceNumber}
                    </div>
                    <div className="pf-num mt-1 text-[13px] font-semibold text-slate-900">
                      {formatCurrency(selected.totalCents)}
                    </div>
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      Dated {formatDate(selected.invoiceDate)} · Tax{' '}
                      <span className="pf-num">
                        {formatCurrency(selected.taxCents)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Line-Item 3-Way Matrix Table */}
                <Table>
                  <thead>
                    <tr>
                      <Th>Line item</Th>
                      <Th className="text-right">PO qty</Th>
                      <Th className="text-right">GRN qty</Th>
                      <Th className="text-right">Inv qty (Δ)</Th>
                      <Th className="text-right">PO unit price</Th>
                      <Th className="text-right">Inv unit price (Δ%)</Th>
                      <Th className="text-right">Overbilling Δ</Th>
                      <Th>Line check</Th>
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
                          <Td>
                            <div className="font-semibold text-slate-900">
                              {line.description}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              Unit: {line.unit}
                              {line.previouslyInvoicedQty > 0
                                ? ` · Prior billed: ${line.previouslyInvoicedQty}`
                                : ''}
                            </div>
                          </Td>
                          <Td className="pf-num whitespace-nowrap text-right text-slate-700">
                            {line.orderedQty}
                          </Td>
                          <Td className="pf-num whitespace-nowrap text-right text-slate-700">
                            {line.receivedQty}
                          </Td>
                          <Td
                            className={`pf-num whitespace-nowrap text-right font-semibold ${
                              qtyMismatch
                                ? 'bg-red-50/80 text-red-800'
                                : 'text-slate-900'
                            }`}
                          >
                            {line.invoicedQty}
                            {qtyMismatch ? (
                              <span className="ml-1 text-[10px] font-bold text-red-700">
                                (+{line.qtyDeltaVsReceived})
                              </span>
                            ) : null}
                          </Td>
                          <Td className="pf-num whitespace-nowrap text-right text-slate-700">
                            {formatCurrency(line.poUnitPriceCents)}
                          </Td>
                          <Td
                            className={`pf-num whitespace-nowrap text-right font-semibold ${
                              priceCrit
                                ? 'bg-red-50/80 text-red-800'
                                : priceWarn
                                  ? 'bg-amber-50/80 text-amber-900'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(line.invoiceUnitPriceCents)}
                            {Math.abs(line.unitPriceVariancePct) > 0.01 ? (
                              <span
                                className={`ml-1 text-[10px] font-bold ${
                                  priceCrit
                                    ? 'text-red-700'
                                    : priceWarn
                                      ? 'text-amber-800'
                                      : 'text-slate-500'
                                }`}
                              >
                                ({line.unitPriceVariancePct > 0 ? '+' : ''}
                                {line.unitPriceVariancePct}%)
                              </span>
                            ) : null}
                          </Td>
                          <Td
                            className={`pf-num whitespace-nowrap text-right font-semibold ${
                              line.overbillingCents > 0
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {line.overbillingCents > 0
                              ? `+${formatCurrency(line.overbillingCents)}`
                              : 'Rp 0'}
                          </Td>
                          <Td>
                            <StatusBadge value={line.lineStatus} />
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </section>
            ) : null}

            {/* Immutable Audit Trail (balanced under 3-Way Matrix) */}
            {selected ? (
              <section className="pf-panel p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12.5px] font-bold text-slate-900">
                      Immutable audit trail
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Append-only PO &amp; invoice ledger events for{' '}
                      {selected.invoiceNumber}
                    </div>
                  </div>
                  <ShieldIcon size={15} className="text-slate-400" />
                </div>

                {!detail.data?.auditTrail?.length ? (
                  <p className="mt-3 text-[11px] text-slate-500">
                    No ledger mutations recorded for this document pair yet.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {detail.data.auditTrail.slice(0, 8).map((entry: any) => (
                      <div
                        key={entry.id}
                        className="rounded-[8px] border border-slate-200/80 bg-slate-50/60 px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[10px] font-bold text-slate-800">
                            {entry.action}
                          </span>
                          <span className="pf-num shrink-0 whitespace-nowrap text-[10px] text-slate-500">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-slate-600">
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

          {/* Right Column: AI Risk Breakdown Panel & Immutable Audit Trail */}
          {selected ? (
            <aside className="space-y-4">
              <section className="pf-panel p-5">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 pb-4">
                  <div>
                    <div className="pf-eyebrow">AI Risk Breakdown</div>
                    <div className="mt-1 text-[15px] font-bold text-slate-900">
                      {selected.invoiceNumber} · {selected.vendor.displayName}
                    </div>
                  </div>
                  {canRun ? (
                    <button
                      type="button"
                      onClick={() => runSingle.mutate(selected.invoiceId)}
                      disabled={runSingle.isPending}
                      className="pf-btn shrink-0 whitespace-nowrap text-[11px] print:hidden"
                    >
                      <SparklesAuditIcon size={13} />
                      <span>
                        {runSingle.isPending ? 'Scanning…' : 'Re-audit'}
                      </span>
                    </button>
                  ) : null}
                </div>

                <div className="mt-4">
                  <RiskGauge
                    score={selected.audit.riskScore}
                    severity={selected.audit.severity}
                  />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-[9px] border border-slate-200/90 bg-slate-50/80 p-3">
                  <div>
                    <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      Recommendation
                    </div>
                    <div className="mt-1">
                      <StatusBadge value={selected.audit.recommendedAction} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      Overbilling exposure
                    </div>
                    <div className="pf-num mt-1 text-[13px] font-bold text-slate-900">
                      {formatCurrency(
                        selected.audit.preventedOverbillingCents,
                      )}
                    </div>
                  </div>
                </div>

                {/* AI Executive Narrative */}
                <div className="mt-4 rounded-[9px] border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.08em] text-[#0d4f67]">
                      Audit summary
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600">
                      {selected.audit.aiSource || activeAiEngine}
                    </span>
                  </div>
                  <p className="mt-2 text-[12px] leading-[1.55] text-slate-700">
                    {selected.audit.aiSummary}
                  </p>
                  <details className="mt-2.5 border-t border-slate-100 pt-2">
                    <summary className="cursor-pointer text-[11px] font-semibold text-[#0d4f67] hover:underline">
                      Root-cause & compliance breakdown
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] leading-[1.55] text-slate-600">
                      {selected.audit.aiRootCause}
                    </pre>
                  </details>
                </div>

                {/* Itemized Anomaly Flags */}
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      Anomaly flags ({selected.audit.anomalies?.length ?? 0})
                    </span>
                    <span className="text-[10.5px] text-slate-400">
                      {selected.vendor.bankAccountVerified === false
                        ? 'Bank unverified'
                        : 'Bank verified'}
                    </span>
                  </div>

                  {!selected.audit.anomalies?.length ? (
                    <div className="mt-2 rounded-[9px] border border-emerald-200 bg-emerald-50/50 p-3 text-[11.5px] text-emerald-900">
                      Zero anomalies detected across quantity, unit price, tax,
                      duplicate billing, split-PO, and vendor compliance rules.
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {selected.audit.anomalies.map(
                        (flag: any, idx: number) => (
                          <div
                            key={`${flag.code}-${idx}`}
                            className="rounded-[9px] border border-slate-200 bg-slate-50/60 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-slate-700">
                                {flag.code}
                              </span>
                              <StatusBadge value={flag.severity} />
                            </div>
                            <div className="mt-1 text-[12px] font-semibold text-slate-900">
                              {flag.title}
                            </div>
                            <p className="mt-1 text-[11px] leading-[1.5] text-slate-600">
                              {flag.detail}
                            </p>
                            {flag.financialImpactCents > 0 ? (
                              <div className="pf-num mt-1.5 text-[11px] font-semibold text-red-700">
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

                {/* Control Actions */}
                <div className="mt-5 border-t border-slate-200/80 pt-4 print:hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                      Finance control decision
                    </span>
                    {selected.audit.decisionAction ? (
                      <StatusBadge value={selected.audit.decisionAction} />
                    ) : null}
                  </div>

                  {canDecide ? (
                    <>
                      <textarea
                        className="pf-input mt-2.5 min-h-[62px] resize-y text-[11.5px]"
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
                          className="pf-btn pf-btn-primary justify-center"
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
                          className="pf-btn justify-center"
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
                        className="pf-btn pf-btn-danger mt-2 w-full justify-center"
                      >
                        <AlertTriangleIcon size={13} />
                        <span>Flag &amp; Generate Dispute Note</span>
                      </button>
                    </>
                  ) : (
                    <div className="mt-2.5 rounded-[9px] border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                      Viewing as{' '}
                      <strong>
                        {ROLE_LABELS[(user?.role as AppRole) ?? 'PROCUREMENT']}
                      </strong>
                      . Payment approval, hold, and formal dispute execution are
                      restricted to <strong>Finance</strong> and{' '}
                      <strong>Administrator</strong> roles.
                    </div>
                  )}

                  {/* Draft Vendor Dispute Memo */}
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setShowDisputeMemo((v) => !v)}
                      className="text-[11px] font-semibold text-[#0d4f67] hover:underline"
                    >
                      {showDisputeMemo
                        ? 'Hide draft vendor dispute memo'
                        : 'Preview draft vendor dispute memo →'}
                    </button>

                    {showDisputeMemo ? (
                      <div className="mt-2 rounded-[9px] border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between gap-2 pb-2">
                          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                            Draft vendor dispute notice
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyDisputeMemo(selected.audit.aiDisputeDraft)
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-slate-300"
                          >
                            <CopyIcon size={12} />
                            <span>Copy</span>
                          </button>
                        </div>
                        <pre className="max-h-[240px] overflow-y-auto whitespace-pre-wrap font-mono text-[10.5px] leading-[1.5] text-slate-700">
                          {selected.audit.aiDisputeDraft}
                        </pre>
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* Interactive AI Audit Copilot */}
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
