'use client';
import { auditCopy, flagText } from '../../../lib/audit-display';
import { useLanguage } from '../../../components/language';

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
import { Ribbons } from '../../../components/ribbons';
import { focusRecord } from '../../../lib/focus-record';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { InvoiceOcrModal } from '../../../components/invoice-ocr-modal';
import { AuditCopilotPanel } from '../../../components/audit-copilot-panel';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  HistoryIcon,
  LayersMatchIcon,
  PrinterIcon,
  RefreshCwIcon,
  SearchIcon,
  UploadIcon,
} from '../../../components/icons';

type FilterTab = 'ALL' | 'ANOMALIES' | 'HIGH_CRITICAL' | 'MATCHED';

const BATCH_POLL_INTERVAL_MS = 400;
const MAX_BATCH_POLL_RETRIES = 5;

function RiskMeter({ score, severity }: { score: number; severity: string }) {
  const { tr } = useLanguage();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const fillColor =
    severity === 'CRITICAL' || severity === 'HIGH'
      ? 'bg-danger'
      : severity === 'MEDIUM'
        ? 'bg-warning'
        : 'bg-success';

  const summaryLine =
    clamped >= 75
      ? tr('Critical overbilling or duplicate exposure detected')
      : clamped >= 45
        ? tr('Material variance requires finance review')
        : clamped >= 20
          ? tr('Minor tolerance or compliance exception')
          : tr('Verified within 3-way control tolerances');

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <div className="pf-num flex items-baseline gap-1">
          <span className="text-2xl font-semibold leading-none tracking-[-0.03em] text-ink">
            {clamped}
          </span>
          <span className="text-sm font-medium text-ink-tertiary">/100</span>
        </div>
        <StatusBadge value={severity} />
      </div>

      {/* Linear Forensic Risk Meter */}
      <div
        className="pf-bar-track mt-3"
        aria-label={tr('Risk score {0} out of 100', clamped)}
      >
        <div
          className={`h-full transition-[width] duration-200 ${fillColor}`}
          style={{ width: `${Math.max(4, clamped)}%` }}
        />
      </div>

      <div className="pf-num mt-1.5 flex items-center justify-between text-xs font-medium text-ink-tertiary">
        <span>{tr('0 · Clean')}</span>
        <span>{tr('45 · Hold')}</span>
        <span>{tr('75 · Critical')}</span>
        <span>100</span>
      </div>

      <p className="mt-2.5 text-sm text-ink-secondary">{summaryLine}</p>
    </div>
  );
}

export default function ThreeWayMatchAuditPage() {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();

  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [search, setSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingDecision, setPendingDecision] = useState<
    'APPROVE' | 'HOLD' | 'DISPUTE'
  >('HOLD');
  const confirmation = useRef<HTMLDialogElement>(null);
  function askDecision(action: typeof pendingDecision) {
    setPendingDecision(action);
    confirmation.current?.showModal();
  }
  const [memoId, setMemoId] = useState('');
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
      const fromUrl = new URLSearchParams(window.location.search).get(
        'invoice',
      );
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
      filteredItems.some((row) => row.invoiceId === selectedInvoiceId)
    ) {
      return selectedInvoiceId;
    }
    return filteredItems[0]?.invoiceId ?? '';
  }, [selectedInvoiceId, filteredItems]);

  const decisionNote = notes[activeId] ?? '';
  const showDisputeMemo = !!activeId && memoId === activeId;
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
          const count =
            next.summary?.auditedInvoiceCount ?? next.processedCount;
          notifyToast(
            tr(
              'AI 3-Way Match Audit completed across {0} invoice{1}.',
              count,
              count === 1 ? '' : 's',
            ),
          );
          window.setTimeout(() => {
            setBatchJob((curr) => (curr?.jobId === next.jobId ? null : curr));
          }, 5000);
        } else if (next.status === 'failed') {
          setBatchPollError(next.error || tr('Batch AI audit job failed.'));
        }
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : tr('Unable to check batch audit job status.');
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
  }, [batchJob, batchPollRetry, invalidateAll, notifyToast, tr]);

  const runSingle = useMutation({
    mutationFn: (invoiceId: string) => api.runMatchAudit(invoiceId),
    onSuccess: async (res) => {
      await invalidateAll();
      notifyToast(
        tr(
          'Re-evaluated {0}: Risk {1}/100 ({2}).',
          res.invoiceNumber,
          res.audit.riskScore,
          tr(res.audit.severity),
        ),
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
      setNotes((previous) => ({ ...previous, [vars.invoiceId]: '' }));
      if (vars.action === 'DISPUTE') {
        setMemoId(vars.invoiceId);
      }
      await invalidateAll();
      const label =
        vars.action === 'APPROVE'
          ? tr('approved for payment release')
          : vars.action === 'HOLD'
            ? tr('placed on compliance hold')
            : tr('flagged & vendor dispute memo generated');
      notifyToast(tr('Invoice {0} {1}.', res.invoiceNumber, label));
    },
  });

  function exportCsv() {
    if (!items.length) return;
    const headers = [
      tr('Invoice Number'),
      tr('Invoice Date'),
      tr('Supplier'),
      tr('Supplier Tax ID'),
      tr('PO Number'),
      tr('GRN Count'),
      tr('PO Total (IDR)'),
      tr('Invoiced Total (IDR)'),
      tr('Fair Payable (IDR)'),
      tr('Potential Overbilling (IDR)'),
      tr('Match Status'),
      tr('Risk Score'),
      tr('Severity'),
      tr('Recommended Action'),
      tr('Finance Decision'),
      tr('Anomaly Codes'),
    ];
    const escapeCell = (val: unknown) => {
      const raw = String(val ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return /[",\n\r]/.test(neutralized)
        ? `"${neutralized.replace(/"/g, '""')}"`
        : neutralized;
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
    notifyToast(tr('Exported 3-way match audit report (CSV).'));
  }

  async function copyDisputeMemo(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notifyToast(tr('Vendor dispute memo copied to clipboard.'));
    } catch {
      notifyToast(tr('Dispute memo ready below for manual copy.'));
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

  const narrative = selected ? auditCopy(selected, lang) : null;
  const selectedOverbill = selected?.audit?.preventedOverbillingCents ?? 0;

  return (
    <div className="max-w-[1440px]">
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="pf-toast fixed bottom-5 right-5 z-[90] flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium print:hidden"
        >
          <CheckIcon size={15} className="text-accent" />
          <span>{toast}</span>
        </div>
      ) : null}

      <InvoiceOcrModal
        open={ocrOpen}
        onClose={() => setOcrOpen(false)}
        onSaved={async (invoiceId, invoiceNumber) => {
          await invalidateAll();
          setFilter('ALL');
          setSearch('');
          setSelectedInvoiceId(invoiceId);
          setMemoId('');
          notifyToast(
            tr('Extracted invoice {0} saved & audited.', invoiceNumber),
          );
        }}
      />

      <PageHeader
        eyebrow={tr('Accounts payable')}
        title={tr('3-Way Match Audit')}
        description={tr(
          'Compare orders, receipts and invoices before releasing payment.',
        )}
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!items.length}
              className="pf-btn"
            >
              <DownloadIcon size={14} />
              <span>{tr('Export CSV')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!items.length}
              className="pf-btn"
            >
              <PrinterIcon size={14} />
              <span>{tr('Print report')}</span>
            </button>
            {canRun ? (
              <>
                <button
                  type="button"
                  onClick={() => setOcrOpen(true)}
                  className="pf-btn"
                >
                  <UploadIcon size={14} />
                  <span>{tr('Upload Invoice (AI OCR)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => runBatch.mutate()}
                  disabled={batchActive || !items.length}
                  className="pf-btn pf-btn-primary"
                >
                  <LayersMatchIcon size={14} />
                  <span>
                    {batchActive ? tr('Auditing queue…') : tr('Run AI Audit')}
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
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <StatusBadge value={batchJob.status} />
              <span className="font-semibold text-ink">
                {batchJob.status === 'completed'
                  ? tr(
                      'Batch audit finished ({0} invoices)',
                      batchJob.processedCount,
                    )
                  : batchJob.status === 'failed'
                    ? tr('Batch audit failed')
                    : batchJob.totalCount > 0
                      ? tr(
                          'Auditing {0} of {1} invoices…',
                          batchJob.processedCount,
                          batchJob.totalCount,
                        )
                      : tr('Queued batch audit…')}
              </span>
            </div>
            <span className="pf-num text-sm font-semibold text-accent">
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

      {/* 4-Cell Financial Metric Ledger Strip */}
      <section className="pf-metric-strip pf-metric-strip-4 mb-5">
        <div className="pf-metric-cell">
          <Ribbons compact />
          <div className="pf-metric-label">{tr('Total audited spend')}</div>
          <div className="pf-metric-value">
            {formatCurrency(kpis.totalAuditedSpendCents)}
          </div>
          <div className="pf-metric-note">
            {tr('Across')} {kpis.auditedInvoiceCount} {tr('supplier invoices')}
          </div>
        </div>

        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('3-Way match rate')}</div>
          <div className="pf-metric-value">
            {Number(kpis.matchRatePct).toLocaleString(
              lang === 'id' ? 'id-ID' : 'en-US',
            )}
            %
          </div>
          <div className="pf-metric-note">
            {kpis.matchedCount} {tr('of')} {kpis.auditedInvoiceCount}{' '}
            {tr('verified clean')}
          </div>
        </div>

        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Flagged anomalies')}</div>
          <div className="pf-metric-value text-danger">
            {kpis.flaggedAnomalyCount}
          </div>
          <div className="pf-metric-note">
            {kpis.totalAnomalyFlags} {tr('risk flags ·')}{' '}
            {kpis.highCriticalCount} {tr('High/Critical')}
          </div>
        </div>

        <div className="pf-metric-cell pf-metric-cell-accent">
          <div className="pf-metric-label text-accent-deep">
            {tr('Potential overbilling')}
          </div>
          <div className="pf-metric-value text-accent-deep">
            {formatCurrency(kpis.preventedOverbillingCents)}
          </div>
          <div className="pf-metric-note text-ink-secondary">
            {tr('Estimated across audited invoices')}
          </div>
        </div>
      </section>

      {overview.isLoading ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_336px]">
          <div className="pf-panel space-y-3 p-5">
            <div className="pf-skeleton h-8 w-64" />
            <div className="pf-skeleton h-12 w-full" />
            <div className="pf-skeleton h-12 w-full" />
            <div className="pf-skeleton h-12 w-full" />
          </div>
          <div className="pf-panel space-y-3 p-5">
            <div className="pf-skeleton h-6 w-40" />
            <div className="pf-skeleton h-20 w-full" />
            <div className="pf-skeleton h-28 w-full" />
          </div>
        </div>
      ) : !items.length ? (
        <div className="pf-panel p-6">
          <EmptyNotice>
            {tr(
              'No supplier invoices exist in this workspace yet. Submit an invoice from',
            )}{' '}
            <Link href="/invoices" className="pf-link underline">
              {tr('Invoices')}
            </Link>{' '}
            {tr('to run automated 3-way matching.')}
          </EmptyNotice>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_336px]">
          {/* Left Column: Invoice Audit Queue + Document comparison & Matrix + Audit Trail */}
          <div className="min-w-0 space-y-5">
            <section className="pf-panel overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-line-subtle px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between print:hidden">
                <div
                  className="pf-audit-tabs inline-flex flex-wrap items-center gap-1 rounded-md border border-line bg-subtle p-1"
                  role="tablist"
                  aria-label={tr('Filter 3-way match results')}
                >
                  {(
                    [
                      ['ALL', tr('All ({0})', items.length)],
                      [
                        'ANOMALIES',
                        tr('Exceptions ({0})', kpis.flaggedAnomalyCount),
                      ],
                      [
                        'HIGH_CRITICAL',
                        tr('High risk ({0})', kpis.highCriticalCount),
                      ],
                      ['MATCHED', tr('Matched ({0})', kpis.matchedCount)],
                    ] as Array<[FilterTab, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={filter === key}
                      onClick={() => setFilter(key)}
                      className={`pf-num rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                        filter === key
                          ? 'border border-line bg-surface text-ink'
                          : 'border border-transparent text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="relative w-full sm:w-[185px]">
                  <SearchIcon
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-tertiary"
                  />
                  <input
                    className="pf-input pl-8 text-sm"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr('Filter invoice, PO, vendor…')}
                    aria-label={tr('Filter audited invoices')}
                  />
                </label>
              </div>

              {!filteredItems.length ? (
                <div className="p-5">
                  <EmptyNotice>
                    {tr('No audited invoices match the selected filter.')}
                  </EmptyNotice>
                </div>
              ) : (
                <Table flat className="pf-records pf-records-three-way-match">
                  <thead>
                    <tr>
                      <Th>{tr('Invoice / PO')}</Th>
                      <Th>{tr('Supplier')}</Th>
                      <Th className="text-right">
                        {tr('Billed / difference')}
                      </Th>
                      <Th className="text-right">{tr('Match / risk')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((row) => {
                      const isSelected = row.invoiceId === activeId;
                      const risk = row.audit.riskScore as number;
                      const overbill = row.audit
                        .preventedOverbillingCents as number;
                      const selectRow = () => {
                        setSelectedInvoiceId(row.invoiceId);
                        focusRecord('invoice-comparison');
                        setMemoId('');
                      };
                      return (
                        <tr
                          key={row.invoiceId}
                          tabIndex={0}
                          aria-selected={isSelected}
                          onClick={selectRow}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              selectRow();
                            }
                          }}
                          className={`is-selectable ${
                            isSelected ? 'is-selected' : ''
                          }`}
                        >
                          <Td label={tr('Invoice')}>
                            <div className="pf-mono whitespace-nowrap text-sm font-semibold text-ink">
                              {row.invoiceNumber}
                            </div>
                            <div className="pf-mono mt-0.5 whitespace-nowrap text-xs text-ink-tertiary">
                              {row.purchaseOrder.number} ·{' '}
                              {row.goodsReceipts?.length ?? 0} {tr('GRN')}
                            </div>
                          </Td>
                          <Td label={tr('Supplier')}>
                            <div className="text-sm font-medium text-ink">
                              {row.vendor.displayName}
                            </div>
                            <div className="mt-0.5 text-xs text-ink-tertiary">
                              {row.vendor.taxId
                                ? tr('Tax ID verified')
                                : tr('Tax ID unverified')}
                            </div>
                          </Td>
                          <Td
                            label={tr('Billed')}
                            className="pf-num whitespace-nowrap text-right"
                          >
                            <div className="text-sm font-medium text-ink">
                              {formatCurrency(row.totalCents)}
                            </div>
                            <div
                              className={`mt-0.5 text-xs font-semibold ${
                                overbill > 0
                                  ? 'text-danger'
                                  : 'text-ink-tertiary'
                              }`}
                            >
                              {overbill > 0
                                ? tr('+{0} overbill', formatCurrency(overbill))
                                : tr('Rp 0 variance')}
                            </div>
                          </Td>
                          <Td
                            label={tr('Match & risk')}
                            className="whitespace-nowrap text-right"
                          >
                            <div className="inline-flex flex-col items-end gap-1">
                              <StatusBadge value={row.audit.matchStatus} />
                              <span
                                className={`pf-mono text-xs font-semibold ${
                                  risk >= 75
                                    ? 'text-danger'
                                    : risk >= 45
                                      ? 'text-warning'
                                      : 'text-ink-tertiary'
                                }`}
                              >
                                {tr('Risk')} {risk}/100
                              </span>
                            </div>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}
            </section>

            {/* Signature Element: 3-Way Reconciliation Tape + Line Matrix */}
            {selected ? (
              <section
                tabIndex={-1}
                id="invoice-comparison"
                className="pf-panel pf-record-detail overflow-hidden"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle px-5 py-4">
                  <div className="min-w-0">
                    <div className="pf-eyebrow">
                      {tr('3-Way Reconciliation Tape')}
                    </div>
                    <h2 className="pf-mono mt-0.5 break-all text-md font-semibold tracking-[-0.015em] text-ink">
                      {selected.purchaseOrder.number} →{' '}
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : tr('No GRN')}{' '}
                      → {selected.invoiceNumber}
                    </h2>
                    <p className="pf-num mt-1 text-xs text-ink-tertiary">
                      {tr('Tolerance thresholds: >')}
                      {selected.audit.priceToleranceWarnPct}
                      {tr('% price warning · >')}
                      {selected.audit.priceToleranceCritPct}
                      {tr('% critical variance')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={selected.invoiceStatus} />
                    <Link
                      href={`/orders/${selected.purchaseOrder.id}`}
                      className="pf-btn pf-btn-sm shrink-0 print:hidden"
                    >
                      <span>{tr('View PO')}</span>
                      <ChevronRightIcon size={13} />
                    </Link>
                  </div>
                </div>

                {/* 4-Stage Horizontal Clearing Tape */}
                <div className="pf-reconcile-tape">
                  <div className="pf-reconcile-step">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('01 · Purchase Order')}
                      </span>
                      <StatusBadge value={selected.purchaseOrder.status} />
                    </div>
                    <div className="pf-mono mt-2 text-sm font-semibold text-ink">
                      {selected.purchaseOrder.number}
                    </div>
                    <div className="pf-num mt-0.5 text-base font-semibold text-ink">
                      {formatCurrency(selected.purchaseOrder.totalCents)}
                    </div>
                    <div className="mt-1 text-xs text-ink-tertiary">
                      {tr('Approver:')}{' '}
                      {selected.purchaseOrder.approvedBy?.name ??
                        tr('Unrecorded')}
                    </div>
                  </div>

                  <div className="pf-reconcile-step">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('02 · Goods Receipt')}
                      </span>
                      <span className="pf-mono rounded-sm border border-line bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-secondary">
                        {selected.goodsReceipts?.length ?? 0} {tr('GRN')}
                      </span>
                    </div>
                    <div className="pf-mono mt-2 truncate text-sm font-semibold text-ink">
                      {selected.goodsReceipts?.length
                        ? selected.goodsReceipts
                            .map((g: any) => g.receiptNumber)
                            .join(', ')
                        : tr('Pending delivery receipt')}
                    </div>
                    <div className="pf-num mt-0.5 text-base font-semibold text-ink">
                      {(selected.audit.lineMatrix ?? []).reduce(
                        (s: number, l: any) => s + Number(l.receivedQty),
                        0,
                      )}{' '}
                      {tr('units verified')}
                    </div>
                    <div className="pf-num mt-1 text-xs text-ink-tertiary">
                      {tr('Fair payable:')}{' '}
                      {formatCurrency(selected.audit.fairPayableTotalCents)}
                    </div>
                  </div>

                  <div className="pf-reconcile-step">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('03 · Vendor Invoice')}
                      </span>
                      <StatusBadge value={selected.audit.matchStatus} />
                    </div>
                    <div className="pf-mono mt-2 text-sm font-semibold text-ink">
                      {selected.invoiceNumber}
                    </div>
                    <div className="pf-num mt-0.5 text-base font-semibold text-ink">
                      {formatCurrency(selected.totalCents)}
                    </div>
                    <div className="pf-num mt-1 text-xs text-ink-tertiary">
                      {formatDate(selected.invoiceDate, lang)} {tr('· Tax')}{' '}
                      {formatCurrency(selected.taxCents)}
                    </div>
                  </div>

                  <div
                    className={`pf-reconcile-step ${
                      selected.audit.matchStatus !== 'MATCHED'
                        ? 'pf-reconcile-step-delta'
                        : 'pf-reconcile-step-clean'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('04 · Net Variance')}
                      </span>
                      <StatusBadge value={selected.audit.severity} />
                    </div>
                    <div
                      className={`pf-num mt-2 text-base font-semibold ${
                        selectedOverbill > 0 ? 'text-danger' : 'text-ink'
                      }`}
                    >
                      {selectedOverbill > 0
                        ? `+${formatCurrency(selectedOverbill)}`
                        : tr('Rp 0 variance')}
                    </div>
                    <div className="mt-1 text-xs text-ink-secondary">
                      {selected.invoiceStatus === 'APPROVED'
                        ? tr('Approved for payment')
                        : selected.audit.decisionAction === 'HELD_FOR_REVIEW'
                          ? tr('On hold')
                          : selected.audit.decisionAction === 'DISPUTED'
                            ? tr('Disputed')
                            : selected.audit.matchStatus === 'MATCHED'
                              ? tr('Matched')
                              : tr('Review needed')}
                    </div>
                  </div>
                </div>

                {/* Line-Item 3-Way Matrix Table */}
                <Table flat className="pf-records pf-records-lines pf-matrix">
                  <thead>
                    <tr>
                      <Th>{tr('Line item')}</Th>
                      <Th className="text-right">{tr('PO / GRN / Inv')}</Th>
                      <Th className="text-right">{tr('PO price')}</Th>
                      <Th className="text-right">{tr('Inv price (Δ%)')}</Th>
                      <Th className="text-right">{tr('Overbill Δ')}</Th>
                      <Th>{tr('Check')}</Th>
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
                          <Td label={tr('Line item')}>
                            <div className="text-sm font-semibold text-ink">
                              {line.description}
                            </div>
                            <div className="mt-0.5 text-xs text-ink-tertiary">
                              {tr('Unit:')} {line.unit}
                              {line.previouslyInvoicedQty > 0
                                ? tr(
                                    ' · Prior billed: {0}',
                                    line.previouslyInvoicedQty,
                                  )
                                : ''}
                            </div>
                          </Td>
                          <Td
                            label={tr('PO / GRN / Inv')}
                            className={`pf-num whitespace-nowrap text-right text-sm ${
                              qtyMismatch
                                ? 'bg-danger-soft font-semibold text-danger'
                                : 'text-ink-secondary'
                            }`}
                          >
                            {line.orderedQty} / {line.receivedQty} /{' '}
                            <strong
                              className={
                                qtyMismatch ? 'text-danger' : 'text-ink'
                              }
                            >
                              {line.invoicedQty}
                            </strong>
                            {qtyMismatch ? (
                              <span className="ml-1 text-xs">
                                (+{line.qtyDeltaVsReceived})
                              </span>
                            ) : null}
                          </Td>
                          <Td
                            label={tr('PO price')}
                            className="pf-num whitespace-nowrap text-right text-sm text-ink-secondary"
                          >
                            {formatCurrency(line.poUnitPriceCents)}
                          </Td>
                          <Td
                            label={tr('Inv price (Δ%)')}
                            className={`pf-num whitespace-nowrap text-right text-sm font-semibold ${
                              priceCrit
                                ? 'bg-danger-soft text-danger'
                                : priceWarn
                                  ? 'bg-warning-soft text-warning'
                                  : 'text-ink'
                            }`}
                          >
                            {formatCurrency(line.invoiceUnitPriceCents)}
                            {Math.abs(line.unitPriceVariancePct) > 0.01 ? (
                              <span className="ml-1 text-xs">
                                ({line.unitPriceVariancePct > 0 ? '+' : ''}
                                {line.unitPriceVariancePct}%)
                              </span>
                            ) : null}
                          </Td>
                          <Td
                            label={tr('Overbill Δ')}
                            className={`pf-num whitespace-nowrap text-right text-sm font-semibold ${
                              line.overbillingCents > 0
                                ? 'text-danger'
                                : 'text-ink-tertiary'
                            }`}
                          >
                            {line.overbillingCents > 0
                              ? `+${formatCurrency(line.overbillingCents)}`
                              : 'Rp 0'}
                          </Td>
                          <Td label={tr('Check')}>
                            <StatusBadge value={line.lineStatus} />
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </section>
            ) : null}

            {/* Interactive Audit Copilot (Full-width reading measure in left column) */}
            {selected ? (
              <AuditCopilotPanel
                key={selected.invoiceId}
                invoiceId={selected.invoiceId}
                invoiceNumber={selected.invoiceNumber}
                defaultEngine={selected.audit.aiSource || activeAiEngine}
                onCopied={notifyToast}
              />
            ) : null}

            {/* Immutable Audit Trail */}
            {selected ? (
              <section className="pf-panel p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="pf-card-title">{tr('Audit trail')}</h3>
                    <p className="pf-card-subtitle">
                      {tr('Chronological ledger entries for')}{' '}
                      <span className="pf-mono">{selected.invoiceNumber}</span>
                    </p>
                  </div>
                  <HistoryIcon size={16} className="text-ink-tertiary" />
                </div>

                {!detail.data?.auditTrail?.length ? (
                  <p className="mt-3 text-sm text-ink-tertiary">
                    {tr(
                      'No ledger mutations recorded for this document pair yet.',
                    )}
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-line-subtle border-t border-line-subtle">
                    {detail.data.auditTrail.slice(0, 8).map((entry: any) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <span className="pf-mono text-xs font-semibold text-ink">
                            {tr(entry.action)}
                          </span>
                          <span className="ml-2 text-xs text-ink-secondary">
                            {entry.actor
                              ? `${entry.actor.name} (${tr(entry.actor.role)})`
                              : tr('Automated check')}
                          </span>
                        </div>
                        <span className="pf-num shrink-0 whitespace-nowrap text-xs text-ink-tertiary">
                          {formatDateTime(entry.createdAt, lang)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : null}
          </div>

          {/* Right Column: Sticky Risk Inspector & Decision Controls */}
          {selected ? (
            <aside className="min-w-0 space-y-5 xl:sticky xl:top-[84px]">
              <section className="pf-panel overflow-hidden">
                <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-4">
                  <div className="min-w-0">
                    <div className="pf-mono text-xs font-semibold text-ink-tertiary">
                      {selected.invoiceNumber}
                    </div>
                    <div className="mt-0.5 text-md font-semibold leading-snug text-ink">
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
                      <RefreshCwIcon size={13} />
                      <span>
                        {runSingle.isPending ? tr('Checking…') : tr('Re-audit')}
                      </span>
                    </button>
                  ) : null}
                </div>

                <div className="divide-y divide-line-subtle">
                  <div className="px-5 py-4">
                    <RiskMeter
                      score={selected.audit.riskScore}
                      severity={selected.audit.severity}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 bg-subtle px-5 py-3.5">
                    <div>
                      <div className="pf-label">{tr('Recommendation')}</div>
                      <div className="mt-1.5">
                        <StatusBadge value={selected.audit.recommendedAction} />
                      </div>
                    </div>
                    <div>
                      <div className="pf-label">
                        {tr('Overbilling exposure')}
                      </div>
                      <div className="pf-num mt-1.5 text-base font-semibold text-ink">
                        {formatCurrency(
                          selected.audit.preventedOverbillingCents,
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Audit Summary */}
                  <div
                    className="px-5 py-4"
                    title={tr(
                      'Evaluated by {0}',
                      selected.audit.aiSource || activeAiEngine,
                    )}
                  >
                    <div className="pf-label">{tr('Audit summary')}</div>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      {narrative?.aiSummary}
                    </p>
                    <details className="mt-3 border-t border-line-subtle pt-2.5">
                      <summary className="cursor-pointer text-xs font-medium text-ink hover:text-accent">
                        {tr('Root-cause & compliance breakdown')}
                      </summary>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-secondary">
                        {narrative?.aiRootCause}
                      </pre>
                    </details>
                  </div>

                  {/* Itemized Anomaly Flags */}
                  <div className="px-5 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('Anomaly flags (')}
                        {selected.audit.anomalies?.length ?? 0})
                      </span>
                      <span className="text-xs text-ink-tertiary">
                        {selected.vendor.bankAccountVerified === false
                          ? tr('Bank unverified')
                          : tr('Bank verified')}
                      </span>
                    </div>

                    {!selected.audit.anomalies?.length ? (
                      <div className="mt-2.5 rounded-sm border border-success-border bg-success-soft p-3 text-xs text-success">
                        {tr(
                          'Zero anomalies detected across quantity, unit price, tax, duplicate billing, split-PO, and vendor compliance rules.',
                        )}
                      </div>
                    ) : (
                      <div className="mt-2.5 divide-y divide-line-subtle">
                        {selected.audit.anomalies.map(
                          (flag: any, idx: number) => (
                            <div key={`${flag.code}-${idx}`} className="py-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="pf-mono text-xs font-semibold text-ink">
                                  {flag.code}
                                </span>
                                <StatusBadge value={flag.severity} />
                              </div>
                              <div className="mt-1 text-sm font-semibold text-ink">
                                {flagText(flag, lang).title}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                                {flagText(flag, lang).detail}
                              </p>
                              {flag.financialImpactCents > 0 ? (
                                <div className="pf-num mt-1.5 text-xs font-semibold text-danger">
                                  {tr('Disputed exposure:')}{' '}
                                  {formatCurrency(flag.financialImpactCents)}
                                </div>
                              ) : null}
                            </div>
                          ),
                        )}
                      </div>
                    )}
                  </div>

                  {canDecide && (
                    <dialog
                      ref={confirmation}
                      key={selected.invoiceId}
                      className="pf-modal-panel pf-decision"
                      aria-labelledby="decision-confirm-title"
                    >
                      <form method="dialog">
                        <div className="pf-eyebrow">
                          {tr('Finance approval')}
                        </div>
                        <h2
                          id="decision-confirm-title"
                          className="text-xl font-semibold tracking-tight"
                        >
                          {pendingDecision === 'APPROVE'
                            ? tr('Approve for payment?')
                            : pendingDecision === 'HOLD'
                              ? tr('Hold this invoice?')
                              : tr('Flag this invoice for dispute?')}
                        </h2>
                        <div className="my-5 rounded-lg bg-subtle p-4">
                          <div className="text-sm text-ink-tertiary">
                            {selected.invoiceNumber} ·{' '}
                            {selected.vendor.displayName}
                          </div>
                          <div className="mt-1 text-2xl font-semibold tracking-tight">
                            {formatCurrency(selected.totalCents)}
                          </div>
                          {selectedOverbill > 0 && (
                            <div className="mt-2 text-sm text-danger">
                              {tr('Estimated difference ·')}{' '}
                              {formatCurrency(selectedOverbill)}
                            </div>
                          )}
                        </div>
                        <p className="text-sm text-ink-secondary">
                          {pendingDecision === 'DISPUTE'
                            ? tr(
                                'A dispute note will be drafted for your review. ',
                              )
                            : ''}
                          {tr('This decision will appear in the audit trail.')}
                        </p>
                        <div className="mt-6 flex flex-wrap justify-end gap-2">
                          <button className="pf-btn">{tr('Cancel')}</button>
                          <button
                            type="button"
                            className="pf-btn pf-btn-primary"
                            disabled={executeDecision.isPending}
                            onClick={() => {
                              confirmation.current?.close();
                              executeDecision.mutate({
                                invoiceId: selected.invoiceId,
                                action: pendingDecision,
                                note: decisionNote,
                              });
                            }}
                          >
                            {pendingDecision === 'APPROVE'
                              ? tr('Confirm approval')
                              : pendingDecision === 'HOLD'
                                ? tr('Confirm hold')
                                : tr('Confirm dispute')}
                          </button>
                        </div>
                      </form>
                    </dialog>
                  )}
                  {/* Finance Control Decisions */}
                  <div className="px-5 py-4 print:hidden">
                    <div className="flex items-center justify-between gap-2">
                      <span className="pf-label">
                        {tr('Finance control decision')}
                      </span>
                      {selected.audit.decisionAction ? (
                        <StatusBadge value={selected.audit.decisionAction} />
                      ) : null}
                    </div>

                    {canDecide ? (
                      <>
                        <label className="pf-field mt-2.5">
                          <span className="sr-only">
                            {tr('Audit decision note')}
                          </span>
                          <textarea
                            className="pf-input min-h-[68px] resize-y text-sm"
                            value={decisionNote}
                            onChange={(e) =>
                              setNotes({ ...notes, [activeId]: e.target.value })
                            }
                            placeholder={tr(
                              'Optional audit note or override justification…',
                            )}
                          />
                        </label>
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={
                              executeDecision.isPending ||
                              selected.invoiceStatus === 'APPROVED'
                            }
                            onClick={() => askDecision('APPROVE')}
                            className={`pf-btn w-full ${
                              selected.audit.recommendedAction === 'APPROVE'
                                ? 'pf-btn-primary'
                                : ''
                            }`}
                          >
                            <CheckIcon size={14} />
                            <span>{tr('Approve')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              executeDecision.isPending ||
                              selected.invoiceStatus === 'APPROVED'
                            }
                            onClick={() => askDecision('HOLD')}
                            className="pf-btn w-full"
                          >
                            <ClockIcon size={14} />
                            <span>{tr('Hold')}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={
                            executeDecision.isPending ||
                            selected.invoiceStatus === 'APPROVED'
                          }
                          onClick={() => askDecision('DISPUTE')}
                          className={`pf-btn mt-2 w-full ${
                            selected.audit.recommendedAction ===
                            'DISPUTE_VENDOR'
                              ? 'pf-btn-primary'
                              : 'pf-btn-danger'
                          }`}
                        >
                          <AlertTriangleIcon size={14} />
                          <span>{tr('Flag & Generate Dispute Note')}</span>
                        </button>
                      </>
                    ) : (
                      <div className="mt-2.5 rounded-sm border border-line bg-subtle p-3 text-xs text-ink-secondary">
                        {tr('Viewing as')}{' '}
                        <strong className="text-ink">
                          {tr(
                            ROLE_LABELS[
                              (user?.role as AppRole) ?? 'PROCUREMENT'
                            ],
                          )}
                        </strong>
                        {tr(
                          '. Payment approval, hold, and formal dispute execution are restricted to Finance and Administrator roles.',
                        )}
                      </div>
                    )}

                    {/* Draft Vendor Dispute Memo */}
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setMemoId(showDisputeMemo ? '' : activeId)
                        }
                        className="pf-link text-xs"
                      >
                        {showDisputeMemo
                          ? tr('Hide draft vendor dispute memo')
                          : tr('Preview draft vendor dispute memo')}
                      </button>

                      {showDisputeMemo ? (
                        <div className="mt-2 border-t border-line-subtle pt-3">
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <span className="pf-label">
                              {tr('Draft vendor dispute notice')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyDisputeMemo(narrative?.aiDisputeDraft ?? '')
                              }
                              className="pf-btn pf-btn-sm"
                            >
                              <CopyIcon size={12} />
                              <span>{tr('Copy')}</span>
                            </button>
                          </div>
                          <pre className="pf-mono max-h-[240px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-line bg-subtle p-3 text-xs leading-relaxed text-ink-secondary">
                            {narrative?.aiDisputeDraft ?? ''}
                          </pre>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
