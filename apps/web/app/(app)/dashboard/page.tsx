'use client';

import { Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { InvoiceReview } from '../../../components/invoice-review';
import { useLanguage } from '../../../components/language';
import { Ribbons } from '../../../components/ribbons';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { STARTER_WORKSPACE_KEY, useAuth } from '../../../lib/auth';
import { api, type StarterAccount } from '../../../lib/api';
import { StatusBadge } from '../../../components/badge';
import { ErrorNotice } from '../../../components/notice';
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  XIcon,
} from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

const roleCopy: Record<
  string,
  {
    title: string;
    subtitle: string;
    primaryHref: string;
    primaryLabel: string;
  }
> = {
  EMPLOYEE: {
    title: 'My procurement requests',
    subtitle:
      'Create purchase requests and follow manager approvals through fulfillment.',
    primaryHref: '/requests/new',
    primaryLabel: 'New purchase request',
  },
  MANAGER: {
    title: 'Approval workspace',
    subtitle:
      'Review pending team purchase requests and approve eligible purchase orders.',
    primaryHref: '/requests',
    primaryLabel: 'Review approvals',
  },
  PROCUREMENT: {
    title: 'Sourcing workspace',
    subtitle:
      'Convert approved demand into vendor RFQs, purchase orders, and goods receipts.',
    primaryHref: '/rfqs',
    primaryLabel: 'Open sourcing',
  },
  FINANCE: {
    title: 'Finance workspace',
    subtitle:
      'Control budget utilization and resolve 3-way invoice match exceptions before disbursement.',
    primaryHref: '/three-way-match',
    primaryLabel: 'Open 3-Way Match',
  },
  ADMIN: {
    title: 'Procurement overview',
    subtitle:
      'Monitor active spend commitments, pending approvals, and 3-way invoice match exceptions.',
    primaryHref: '/three-way-match',
    primaryLabel: 'Open 3-Way Match',
  },
};

type StarterGuide = {
  organizationName: string;
  organizationSlug: string;
  starterAccounts: StarterAccount[];
};

type SupplierShare = {
  id: string;
  label: string;
  fullName: string;
  sharePct: number;
  spendCents: number;
  orders: number;
  highlight?: boolean;
};

type BudgetSpendRow = {
  id: string;
  category: string;
  department: string;
  fiscalYear: number;
  spendCents: number;
  allocatedCents: number;
  availableCents: number;
  utilizationPct: number;
};

type InvoiceBarItem = {
  id: string;
  number: string;
  shortLabel: string;
  vendorName: string;
  totalCents: number;
  status: string;
  matchStatus: string;
  severity: string;
  riskScore: number | null;
  preventedOverbillingCents: number;
  flagged: boolean;
};

function compactAmount(value: number, lang: 'id' | 'en', currency = false) {
  const fmt = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  return (
    (currency ? 'Rp' : '') + fmt.format(Number.isFinite(value) ? value : 0)
  );
}
function InvoiceAuditChart({
  items,
  selectedId,
  onSelect,
  onOpenInvoice,
}: {
  items: InvoiceBarItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenInvoice: (id: string) => void;
}) {
  const { tr, lang } = useLanguage();
  if (!items.length) {
    return (
      <div className="flex h-[184px] flex-col items-center justify-center rounded-md border border-dashed border-line px-5 text-center">
        <p className="text-sm text-ink-tertiary">
          {tr('No invoices match this filter yet.')}
        </p>
      </div>
    );
  }

  const maxAmount = Math.max(...items.map((s) => s.totalCents), 1);
  const selected = items.find((i) => i.id === selectedId) ?? items[0];

  return (
    <div>
      <div
        className="mt-2 grid h-[156px] items-end gap-2.5 border-b border-line pb-2 pt-3"
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
        role="listbox"
        aria-label={tr('Recent invoices by amount and audit status')}
      >
        {items.map((item) => {
          const heightPct = Math.max(
            18,
            Math.round((item.totalCents / maxAmount) * 100),
          );
          const isSelected = selected?.id === item.id;

          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              title={`${item.number} · ${item.vendorName} · ${formatCurrency(item.totalCents)}`}
              onMouseEnter={() => onSelect(item.id)}
              onFocus={() => onSelect(item.id)}
              onClick={() => onOpenInvoice(item.id)}
              className="group flex h-full min-w-0 flex-col items-center justify-end gap-1.5 border-0 bg-transparent p-0 text-left"
            >
              <span className="pf-num text-xs text-ink-tertiary transition-colors group-hover:text-ink">
                {compactAmount(item.totalCents / 100, lang, true)}
              </span>

              <div className="relative flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-sm transition-opacity"
                  style={{
                    height: `${heightPct}%`,
                    opacity: isSelected ? 1 : 0.72,
                    background: item.flagged
                      ? 'linear-gradient(var(--accent-border),var(--accent-soft))'
                      : 'linear-gradient(var(--bg-muted),var(--bg-subtle))',
                    borderTop: item.flagged
                      ? '2.5px solid var(--accent)'
                      : '2.5px solid var(--success-on-dark)',
                    boxShadow: isSelected
                      ? 'inset 0 0 0 1px var(--accent)'
                      : 'none',
                  }}
                />
              </div>

              <span
                className={`pf-mono w-full truncate text-center text-xs ${
                  isSelected ? 'font-semibold text-ink' : 'text-ink-tertiary'
                }`}
              >
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-subtle px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pf-mono text-xs font-semibold text-ink">
                {selected.number}
              </span>
              <span
                className="pf-mono text-xs font-medium"
                style={{
                  color: selected.flagged
                    ? 'var(--danger-on-dark)'
                    : 'var(--success-on-dark)',
                }}
              >
                {selected.riskScore !== null
                  ? tr('Risk {0}/100', selected.riskScore)
                  : tr(selected.matchStatus).replaceAll('_', ' ')}
              </span>
            </div>
            <div className="mt-0.5 truncate text-xs text-ink-tertiary">
              {selected.vendorName} ·{' '}
              <span className="pf-num text-ink">
                {formatCurrency(selected.totalCents)}
              </span>
            </div>
          </div>

          <Link
            href={`/three-way-match?invoice=${encodeURIComponent(selected.id)}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line"
          >
            <span>{tr('Inspect')}</span>
            <ChevronRightIcon size={13} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const { tr, lang } = useLanguage();
  const router = useRouter();
  const { user } = useAuth();
  const [starterGuide, setStarterGuide] = useState<StarterGuide | null>(null);
  const [tableTab, setTableTab] = useState<'budgets' | 'requests'>('budgets');
  const [invoiceFilter, setInvoiceFilter] = useState<
    'ALL' | 'FLAGGED' | 'CLEAN'
  >('ALL');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    null,
  );
  const [hoveredSupplierId, setHoveredSupplierId] = useState<string | null>(
    null,
  );

  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.dashboard,
  });

  const d = q.data;
  const role = d?.role ?? user?.role ?? 'EMPLOYEE';
  const isEmployee = role === 'EMPLOYEE';
  const hasServerAnalytics = Boolean(d?.analytics?.invoiceBreakdown);

  // Live fallback queries ONLY when viewing against an older API build without dashboard.analytics
  const fallbackMatchAudits = useQuery({
    queryKey: ['dashboard-fallback-match-audits'],
    queryFn: api.matchAudits,
    enabled: Boolean(d) && !isEmployee && !hasServerAnalytics,
    staleTime: 60_000,
  });

  const fallbackOrders = useQuery({
    queryKey: ['dashboard-fallback-orders'],
    queryFn: api.orders,
    enabled: Boolean(d) && !isEmployee && !hasServerAnalytics,
    staleTime: 60_000,
  });

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STARTER_WORKSPACE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StarterGuide;
        if (parsed?.starterAccounts?.length) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setStarterGuide(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function dismissStarterGuide() {
    setStarterGuide(null);
    try {
      window.sessionStorage.removeItem(STARTER_WORKSPACE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  // Real Budget & Spend rows (server analytics OR direct fallback from d.budgets)
  const budgetRows: BudgetSpendRow[] = useMemo(() => {
    const serverCats = d?.analytics?.spendByCategory;
    if (serverCats?.length) {
      return serverCats.map((b: any) => ({
        id: b.id,
        category: b.category,
        department: b.department,
        fiscalYear: b.fiscalYear,
        spendCents: Number(b.spendCents ?? 0),
        allocatedCents: Number(b.allocatedCents ?? 0),
        availableCents: Number(
          b.availableCents ??
            Math.max(
              0,
              Number(b.allocatedCents ?? 0) - Number(b.spendCents ?? 0),
            ),
        ),
        utilizationPct: Number(b.utilizationPct ?? 0),
      }));
    }
    return (d?.budgets ?? []).map((b: any) => {
      const allocated = Number(b.allocatedCents ?? 0);
      const spend =
        Number(b.verifiedCents ?? 0) + Number(b.committedCents ?? 0);
      return {
        id: b.id,
        category: b.name,
        department: b.department?.name ?? tr('General'),
        fiscalYear: b.fiscalYear,
        spendCents: spend,
        allocatedCents: allocated,
        availableCents: Math.max(0, allocated - spend),
        utilizationPct: allocated
          ? Math.min(100, Math.round((spend / allocated) * 100))
          : 0,
      };
    });
  }, [d, tr]);

  // Real Key suppliers (server analytics OR live derivation from api.orders)
  const keySuppliers: SupplierShare[] = useMemo(() => {
    const serverSuppliers = d?.analytics?.keySuppliers;
    if (serverSuppliers?.length) {
      return serverSuppliers;
    }
    const orders: any[] = fallbackOrders.data ?? [];
    if (!orders.length) return [];

    const byVendor = new Map<
      string,
      { id: string; fullName: string; spendCents: number; orders: number }
    >();

    for (const po of orders) {
      const vid = po.vendor?.id ?? po.vendorId;
      const vName = po.vendor?.displayName ?? tr('Vendor');
      if (!vid) continue;
      const poTotal = (po.items ?? []).reduce(
        (sum: number, item: any) =>
          sum +
          Math.round(
            Number(item.quantityOrdered ?? 0) *
              Number(item.unitPriceCents ?? 0),
          ),
        0,
      );
      const cur = byVendor.get(vid) ?? {
        id: vid,
        fullName: vName,
        spendCents: 0,
        orders: 0,
      };
      cur.spendCents += poTotal;
      cur.orders += 1;
      byVendor.set(vid, cur);
    }

    const sorted = Array.from(byVendor.values()).sort(
      (a, b) => b.spendCents - a.spendCents || b.orders - a.orders,
    );
    const total = sorted.reduce(
      (s, v) => s + (v.spendCents > 0 ? v.spendCents : v.orders),
      0,
    );
    if (!total) return [];

    const top3 = sorted.slice(0, 3).map((v) => ({
      id: v.id,
      label: v.fullName
        .replace(/^(PT|CV|UD)\.?\s+/i, '')
        .split(/\s+/)[0]
        .slice(0, 10),
      fullName: v.fullName,
      sharePct: Math.max(
        1,
        Math.round(
          ((v.spendCents > 0 ? v.spendCents : v.orders) / total) * 100,
        ),
      ),
      spendCents: v.spendCents,
      orders: v.orders,
    }));

    const rest = sorted.slice(3);
    if (rest.length > 0) {
      const used = top3.reduce((s, x) => s + x.sharePct, 0);
      top3.push({
        id: 'others',
        label: tr('Others'),
        fullName: tr('{0} other suppliers', rest.length),
        sharePct: Math.max(1, 100 - used),
        spendCents: rest.reduce((s, x) => s + x.spendCents, 0),
        orders: rest.reduce((s, x) => s + x.orders, 0),
      });
      return top3.map((item, i) => ({
        ...item,
        highlight: i === 0,
      }));
    }
    return top3.map((item, i) => ({ ...item, highlight: i === 0 }));
  }, [d, fallbackOrders.data, tr]);

  // Real Invoice Audit Breakdown (server analytics OR live derivation from api.matchAudits)
  const invoiceItems: InvoiceBarItem[] = useMemo(() => {
    const serverBreakdown = d?.analytics?.invoiceBreakdown;
    if (serverBreakdown?.length) {
      return serverBreakdown;
    }
    const items: any[] = fallbackMatchAudits.data?.items ?? [];
    return items.slice(0, 8).map((row: any) => {
      const matchStatus = row.audit?.matchStatus ?? 'PENDING';
      const flagged = matchStatus !== 'MATCHED';
      const num = String(row.invoiceNumber ?? 'INV');
      return {
        id: row.invoiceId,
        number: num,
        shortLabel: num.replace(/^INV-\d{4}-/i, '#').slice(0, 10),
        vendorName: row.vendor?.displayName ?? tr('Unknown vendor'),
        totalCents: Number(row.totalCents ?? 0),
        status: row.status ?? matchStatus,
        matchStatus,
        severity: row.audit?.severity ?? (flagged ? 'HIGH' : 'LOW'),
        riskScore: row.audit?.riskScore ?? null,
        preventedOverbillingCents: Number(
          row.audit?.preventedOverbillingCents ?? 0,
        ),
        flagged,
      };
    });
  }, [d, fallbackMatchAudits.data, tr]);

  const filteredInvoices = useMemo(() => {
    if (invoiceFilter === 'FLAGGED') {
      return invoiceItems.filter((i) => i.flagged);
    }
    if (invoiceFilter === 'CLEAN') {
      return invoiceItems.filter((i) => !i.flagged);
    }
    return invoiceItems;
  }, [invoiceItems, invoiceFilter]);

  const flaggedCount = invoiceItems.filter((i) => i.flagged).length;
  const cleanCount = invoiceItems.length - flaggedCount;
  const auditHydrating =
    !isEmployee && !hasServerAnalytics && fallbackMatchAudits.isLoading;

  const totalPreventedCents =
    d?.analytics?.totalPreventedCents !== undefined
      ? Number(d.analytics.totalPreventedCents)
      : Number(
          fallbackMatchAudits.data?.kpis?.preventedOverbillingCents ??
            fallbackMatchAudits.data?.summary?.preventedOverbillingCents ??
            invoiceItems.reduce((s, i) => s + i.preventedOverbillingCents, 0),
        );

  const totalInvoiceCents =
    d?.analytics?.totalInvoiceCents !== undefined
      ? Number(d.analytics.totalInvoiceCents)
      : Number(
          fallbackMatchAudits.data?.kpis?.totalAuditedSpendCents ??
            fallbackMatchAudits.data?.summary?.totalAuditedSpendCents ??
            invoiceItems.reduce((s, i) => s + i.totalCents, 0),
        );

  const totalOrdersCount =
    d?.analytics?.totalOrders !== undefined
      ? Number(d.analytics.totalOrders)
      : (fallbackOrders.data?.length ??
        Number(d?.metrics?.activePurchaseOrders ?? 0));

  const matchCompliancePct =
    d?.analytics?.matchCompliancePct !== undefined
      ? Number(d.analytics.matchCompliancePct)
      : fallbackMatchAudits.data?.kpis?.matchRatePct !== undefined
        ? Math.round(Number(fallbackMatchAudits.data.kpis.matchRatePct))
        : invoiceItems.length
          ? Math.round((cleanCount / invoiceItems.length) * 100)
          : 100;

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="pf-skeleton h-12 w-80" />
          <div className="pf-skeleton h-10 w-52 rounded-full" />
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="pf-skeleton h-52 rounded-lg lg:col-span-5" />
          <div className="pf-skeleton h-52 rounded-lg lg:col-span-4" />
          <div className="pf-skeleton h-52 rounded-lg lg:col-span-3" />
        </div>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="pf-skeleton h-80 rounded-lg" />
          <div className="pf-skeleton h-80 rounded-lg" />
        </div>
      </div>
    );
  }

  if (q.error) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-4">
        <ErrorNotice message={q.error.message} />
        <button
          type="button"
          className="pf-btn pf-btn-obsidian"
          onClick={() => q.refetch()}
        >
          <RefreshCwIcon size={14} />
          {tr('Retry loading dashboard')}
        </button>
      </div>
    );
  }

  const copy = roleCopy[role] ?? roleCopy.EMPLOYEE;
  const effectiveTableTab = isEmployee ? 'requests' : tableTab;

  const overviewItems = isEmployee
    ? [
        {
          value: compactAmount(d.metrics.visibleRequests ?? 0, lang),
          label: tr('Total requests'),
          sub: tr('In your scope'),
          tone: 'neutral' as const,
        },
        {
          value: compactAmount(d.metrics.pendingApprovals ?? 0, lang),
          label: tr('Awaiting approval'),
          sub: tr('With manager'),
          tone:
            (d.metrics.pendingApprovals ?? 0) > 0
              ? ('amber' as const)
              : ('emerald' as const),
        },
        {
          value: compactAmount(d.metrics.approvedRequests ?? 0, lang),
          label: tr('Approved'),
          sub: tr('Ready for sourcing'),
          tone: 'emerald' as const,
        },
      ]
    : [
        {
          value: compactAmount(totalOrdersCount, lang),
          label: tr('Purchase orders'),
          sub: tr('{0} active', d.metrics.activePurchaseOrders ?? 0),
          tone: 'neutral' as const,
        },
        {
          value: auditHydrating
            ? '—'
            : compactAmount(totalInvoiceCents / 100, lang, true),
          label: tr('Audited invoices'),
          sub: auditHydrating
            ? tr('Loading…')
            : tr(
                '{0} records',
                invoiceItems.length || d.metrics.invoicesNeedingAttention || 0,
              ),
          tone: 'neutral' as const,
        },
        {
          value: auditHydrating ? '—' : `${matchCompliancePct}%`,
          label: tr('Match rate'),
          sub: auditHydrating
            ? tr('Checking…')
            : flaggedCount > 0
              ? tr('{0} flagged', flaggedCount)
              : tr('All within tolerance'),
          tone: auditHydrating
            ? ('neutral' as const)
            : flaggedCount > 0
              ? ('coral' as const)
              : ('emerald' as const),
        },
      ];

  // Role-specific actionable queue (every row links directly to resolve work)
  const actionQueue: Array<{
    label: string;
    detail: string;
    count: number;
    href: string;
    urgentWhenPositive?: boolean;
  }> =
    role === 'EMPLOYEE'
      ? [
          {
            label: tr('Requests awaiting approval'),
            detail: tr('Track manager review status'),
            count: d.metrics.pendingApprovals ?? 0,
            href: '/requests',
          },
          {
            label: tr('Approved requests'),
            detail: tr('Handed off to procurement team'),
            count: d.metrics.approvedRequests ?? 0,
            href: '/requests',
          },
          {
            label: tr('Department budgets'),
            detail: tr('Check available fiscal allocation'),
            count: d.metrics.budgetCount ?? 0,
            href: '/budgets',
          },
        ]
      : role === 'MANAGER'
        ? [
            {
              label: tr('Team PRs awaiting approval'),
              detail: tr('Approve or reject direct-report demand'),
              count: d.metrics.pendingApprovals ?? 0,
              href: '/requests',
              urgentWhenPositive: true,
            },
            {
              label: tr('Draft POs awaiting sign-off'),
              detail: tr('Review before issuance to suppliers'),
              count: d.metrics.pendingPurchaseOrders ?? 0,
              href: '/orders',
              urgentWhenPositive: true,
            },
            {
              label: tr('Active team POs'),
              detail: tr('Issued orders currently in fulfillment'),
              count: d.metrics.activePurchaseOrders ?? 0,
              href: '/orders',
            },
          ]
        : role === 'PROCUREMENT'
          ? [
              {
                label: tr('Open supplier RFQs'),
                detail: tr('Collect & evaluate vendor quotations'),
                count: d.metrics.openRfqs ?? 0,
                href: '/rfqs',
                urgentWhenPositive: true,
              },
              {
                label: tr('Quotes ready for award'),
                detail: tr('Compare bids and issue POs'),
                count: d.metrics.quotesAwaitingAction ?? 0,
                href: '/rfqs',
                urgentWhenPositive: true,
              },
              {
                label: tr('POs awaiting goods receipt'),
                detail: tr('Record deliveries to enable 3-way match'),
                count: d.metrics.receiptsDue ?? 0,
                href: '/orders',
                urgentWhenPositive: true,
              },
            ]
          : role === 'FINANCE'
            ? [
                {
                  label: tr('Open invoices awaiting review'),
                  detail:
                    flaggedCount > 0
                      ? tr(
                          '{0} flagged anomalies · resolve before payment',
                          flaggedCount,
                        )
                      : tr('Inspect anomalies and approve verified payables'),
                  count: d.metrics.invoicesNeedingAttention ?? 0,
                  href: '/three-way-match',
                  urgentWhenPositive: true,
                },
                {
                  label: tr('Draft POs awaiting approval'),
                  detail: tr('Verify budget commitment'),
                  count: d.metrics.pendingPurchaseOrders ?? 0,
                  href: '/orders',
                  urgentWhenPositive: true,
                },
                {
                  label: tr('Active fiscal budgets'),
                  detail: tr('Track committed vs. verified spend'),
                  count: d.metrics.budgetCount ?? 0,
                  href: '/budgets',
                },
              ]
            : [
                {
                  label: tr('Open invoices awaiting review'),
                  detail:
                    flaggedCount > 0
                      ? tr(
                          '{0} flagged anomalies · resolve before payment',
                          flaggedCount,
                        )
                      : tr('Check invoices before payment'),
                  count: d.metrics.invoicesNeedingAttention ?? 0,
                  href: '/three-way-match',
                  urgentWhenPositive: true,
                },
                {
                  label: tr('Pending PR approvals'),
                  detail: tr('Demand waiting on manager decision'),
                  count: d.metrics.pendingApprovals ?? 0,
                  href: '/requests',
                  urgentWhenPositive: true,
                },
                {
                  label: tr('Open RFQs & receipts due'),
                  detail: tr(
                    '{0} RFQs · {1} deliveries due',
                    d.metrics.openRfqs ?? 0,
                    d.metrics.receiptsDue ?? 0,
                  ),
                  count:
                    (d.metrics.openRfqs ?? 0) + (d.metrics.receiptsDue ?? 0),
                  href: '/orders',
                },
              ];

  const activeSupplier =
    keySuppliers.find((s) => s.id === hoveredSupplierId) ??
    keySuppliers[0] ??
    null;

  const refreshAll = () => {
    q.refetch();
    qc.invalidateQueries({ queryKey: ['match-audits'] });
    if (!isEmployee && !hasServerAnalytics) {
      fallbackMatchAudits.refetch();
      fallbackOrders.refetch();
    }
  };

  const reviewEnabled = role === 'ADMIN' || role === 'FINANCE';
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header
        className={
          reviewEnabled
            ? 'flex flex-wrap items-center justify-between gap-4'
            : 'pf-role-hero'
        }
      >
        {!reviewEnabled && <Ribbons compact />}
        <div className="min-w-0">
          <h1 className="pf-page-title">{tr(copy.title)}</h1>
          {!reviewEnabled && (
            <p className="mt-1.5 text-sm text-ink-secondary">
              {tr(copy.subtitle)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            aria-label={tr('Refresh')}
            type="button"
            className="pf-icon-btn"
            disabled={q.isFetching}
            onClick={refreshAll}
          >
            <RefreshCwIcon
              size={16}
              className={q.isFetching ? 'animate-spin' : ''}
            />
          </button>
          <Link href={copy.primaryHref} className="pf-btn pf-btn-obsidian">
            {tr(copy.primaryLabel)}
            <ChevronRightIcon size={15} />
          </Link>
        </div>
      </header>

      {starterGuide ? (
        <section className="pf-panel border-accent-border bg-accent-soft p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="pf-eyebrow text-accent-deep">
                {tr('Starter workspace ready')}
              </div>
              <div className="mt-1 text-md font-semibold text-ink">
                {starterGuide.organizationName}{' '}
                <span className="pf-mono text-xs font-normal text-ink-secondary">
                  ({starterGuide.organizationSlug})
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                {tr(
                  'Sample role accounts share your setup password. Sign out and sign in with any account below to verify role boundaries.',
                )}
              </p>
            </div>

            <button
              type="button"
              className="pf-icon-btn"
              aria-label={tr('Dismiss starter workspace guide')}
              onClick={dismissStarterGuide}
            >
              <XIcon size={15} />
            </button>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {starterGuide.starterAccounts.map((acc) => (
              <div
                key={acc.email}
                className="rounded-md border border-accent-border bg-surface px-3.5 py-2.5"
              >
                <div className="pf-mono text-xs font-semibold text-accent-deep">
                  {tr(acc.role)}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-ink">
                  {acc.name}
                </div>
                <div className="pf-mono mt-0.5 break-all text-xs text-ink-secondary">
                  {acc.email}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {reviewEnabled && (
        <Suspense fallback={<div className="pf-skeleton h-80" />}>
          <InvoiceReview />
        </Suspense>
      )}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="pf-panel flex min-w-0 flex-col justify-between p-5 xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-medium text-ink">
                {tr('Workspace totals')}
              </h2>
              <p className="text-xs text-ink-tertiary">
                {tr('Activity for your role')}
              </p>
            </div>
            <Link
              href={isEmployee ? '/requests' : '/orders'}
              className="pf-icon-btn"
              aria-label={
                isEmployee
                  ? tr('Open purchase requests')
                  : tr('Open purchase orders')
              }
            >
              <ArrowUpRightIcon size={14} />
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-4">
            {overviewItems.map((item) => (
              <div key={item.label} className="min-w-0">
                <div className="pf-num text-base font-medium tracking-[-0.03em] text-ink sm:text-xl">
                  {item.value}
                </div>
                <div className="mt-1 text-xs font-medium text-ink">
                  {item.label}
                </div>
                <div className="mt-1">
                  {item.tone === 'neutral' ? (
                    <span className="pf-num block text-xs text-ink-tertiary">
                      {item.sub}
                    </span>
                  ) : (
                    <span
                      className={`pf-num pf-stat-chip ${
                        item.tone === 'coral'
                          ? 'pf-stat-chip-danger'
                          : item.tone === 'amber'
                            ? 'pf-stat-chip-warning'
                            : 'pf-stat-chip-success'
                      }`}
                    >
                      {item.sub}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-tertiary">
            <span>
              {isEmployee
                ? tr(
                    '{0} department budgets active',
                    d.metrics.budgetCount ?? 0,
                  )
                : totalPreventedCents > 0
                  ? tr('Potential overbilling')
                  : tr('3-Way Match protection status')}
            </span>
            <span
              className={`pf-num pf-stat-chip ${
                !isEmployee && (totalPreventedCents > 0 || flaggedCount > 0)
                  ? 'pf-stat-chip-danger'
                  : 'pf-stat-chip-success'
              }`}
            >
              {isEmployee
                ? tr('Active')
                : auditHydrating
                  ? tr('Syncing…')
                  : totalPreventedCents > 0
                    ? formatCurrency(totalPreventedCents)
                    : flaggedCount > 0
                      ? tr(
                          '{0} exception{1} flagged',
                          flaggedCount,
                          flaggedCount === 1 ? '' : 's',
                        )
                      : tr('No exceptions')}
            </span>
          </div>
        </div>

        <div className="pf-panel flex min-w-0 flex-col justify-between p-5 xl:col-span-4">
          <div className="mb-3">
            <h2 className="text-base font-medium text-ink">
              {tr('Action queue')}
            </h2>
            <p className="text-xs text-ink-tertiary">
              {tr('Work awaiting your attention')}
            </p>
          </div>

          <div className="space-y-2">
            {actionQueue.map((item) => {
              const isUrgent = item.urgentWhenPositive && item.count > 0;
              const isClear = item.urgentWhenPositive && item.count === 0;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className="pf-action-row"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ink">
                      {item.label}
                    </div>
                    <div className="truncate text-xs text-ink-tertiary">
                      {item.detail}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`pf-action-count ${
                        isUrgent
                          ? 'pf-action-count-urgent'
                          : isClear
                            ? 'pf-action-count-clear'
                            : ''
                      }`}
                    >
                      {item.count}
                    </span>
                    <ChevronRightIcon size={14} className="text-ink-tertiary" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="pf-panel flex min-w-0 flex-col justify-between p-5 md:col-span-2 xl:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-medium text-ink">
                {isEmployee ? tr('Request steps') : tr('Key Suppliers')}
              </h2>
              <div className="pf-num mt-0.5 truncate text-xs text-ink-tertiary">
                {isEmployee ? (
                  tr('Standard request lifecycle')
                ) : activeSupplier ? (
                  <>
                    <span className="font-medium text-ink">
                      {activeSupplier.fullName}
                    </span>{' '}
                    · {activeSupplier.orders} {tr('POs')}
                  </>
                ) : (
                  tr('{0} active suppliers', d.metrics.vendorCount ?? 0)
                )}
              </div>
            </div>

            <Link
              href={isEmployee ? '/requests/new' : '/vendors'}
              className="pf-icon-btn"
              aria-label={
                isEmployee ? tr('Create request') : tr('View all suppliers')
              }
            >
              <ArrowUpRightIcon size={14} />
            </Link>
          </div>

          {!isEmployee && keySuppliers.length > 0 ? (
            <div className="mt-4 grid h-[132px] grid-cols-4 items-end gap-2">
              {keySuppliers.slice(0, 4).map((sup) => {
                const barPct = Math.max(26, Math.min(100, sup.sharePct * 1.55));
                const isAccent = Boolean(sup.highlight);
                const isFocused = activeSupplier?.id === sup.id;

                return (
                  <button
                    key={sup.id}
                    type="button"
                    onMouseEnter={() => setHoveredSupplierId(sup.id)}
                    onFocus={() => setHoveredSupplierId(sup.id)}
                    onClick={() => router.push('/vendors')}
                    title={`${sup.fullName} · ${formatCurrency(sup.spendCents)} (${sup.sharePct}%)`}
                    className="flex h-full min-w-0 flex-col justify-end border-0 bg-transparent p-0 text-left"
                  >
                    <div className="pf-num mb-1 text-base font-medium leading-none text-ink">
                      {sup.sharePct}%
                    </div>
                    <div
                      className="relative flex w-full flex-col justify-end overflow-hidden rounded-sm px-1.5 pb-1.5 transition-opacity"
                      style={{
                        height: `${barPct}%`,
                        opacity: isFocused ? 1 : 0.84,
                        background: isAccent
                          ? 'linear-gradient(var(--accent-border),var(--accent-soft))'
                          : 'linear-gradient(var(--bg-muted),var(--bg-subtle))',
                        borderTop: isAccent
                          ? '2px solid var(--accent)'
                          : '2px solid var(--border-strong)',
                      }}
                    >
                      <span className="truncate text-xs font-medium text-ink">
                        {sup.label === 'Others' ? tr(sup.label) : sup.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : isEmployee ? (
            <ol className="mt-4 space-y-2 text-xs text-ink-tertiary">
              <li className="flex items-center justify-between rounded-sm bg-subtle px-3 py-2">
                <span className="font-medium text-ink">
                  {tr('1. Submit request')}
                </span>
                <span>{tr('Line items & budget')}</span>
              </li>
              <li className="flex items-center justify-between rounded-sm bg-subtle px-3 py-2">
                <span className="font-medium text-ink">
                  {tr('2. Manager approval')}
                </span>
                <span>{tr('Policy check')}</span>
              </li>
              <li className="flex items-center justify-between rounded-sm bg-subtle px-3 py-2">
                <span className="font-medium text-ink">
                  {tr('3. Sourcing & PO')}
                </span>
                <span>{tr('Fulfillment')}</span>
              </li>
            </ol>
          ) : (
            <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-line p-4 text-center">
              <p className="text-xs text-ink-tertiary">
                {tr('No supplier spend recorded yet.')}
              </p>
              <Link
                href="/vendors"
                className="mt-2 text-xs font-semibold text-ink underline"
              >
                {tr('Open supplier register')}
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.44fr)_minmax(0,1fr)]">
        <div className="pf-panel flex min-w-0 flex-col overflow-hidden p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-md font-medium tracking-[-0.015em] text-ink">
                {effectiveTableTab === 'budgets'
                  ? tr('Budget and spend')
                  : tr('Recent requests')}
              </h2>
              <p className="mt-0.5 text-xs text-ink-tertiary">
                {effectiveTableTab === 'budgets'
                  ? tr('Spend and commitments by department')
                  : tr('Latest activity across your requests')}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!isEmployee ? (
                <div
                  className="pf-seg"
                  role="tablist"
                  aria-label={tr('Dashboard table view')}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableTab === 'budgets'}
                    className={`pf-seg-btn ${
                      effectiveTableTab === 'budgets' ? 'is-active' : ''
                    }`}
                    onClick={() => setTableTab('budgets')}
                  >
                    {tr('Budgets')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableTab === 'requests'}
                    className={`pf-seg-btn ${
                      effectiveTableTab === 'requests' ? 'is-active' : ''
                    }`}
                    onClick={() => setTableTab('requests')}
                  >
                    {tr('Requests')}
                  </button>
                </div>
              ) : null}

              <Link
                href={
                  effectiveTableTab === 'budgets' ? '/budgets' : '/requests'
                }
                className="pf-seg-btn"
              >
                {tr('View all')}
              </Link>
            </div>
          </div>

          {effectiveTableTab === 'budgets' ? (
            budgetRows.length > 0 ? (
              <div className="pf-records pf-records-lines overflow-x-auto">
                <table className="pf-table">
                  <thead>
                    <tr>
                      <th>{tr('Budget')}</th>
                      <th className="text-right">{tr('Allocated')}</th>
                      <th className="text-right">{tr('Used')}</th>
                      <th className="text-right">{tr('Available')}</th>
                      <th>{tr('Utilization')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {budgetRows.map((row) => {
                      const pct = row.utilizationPct;
                      const dotColor =
                        pct >= 85
                          ? 'var(--danger-on-dark)'
                          : pct >= 60
                            ? 'var(--warning-on-dark)'
                            : 'var(--success-on-dark)';
                      const clampedPos = Math.max(8, Math.min(94, pct));

                      return (
                        <tr key={row.id}>
                          <td
                            data-label="Budget"
                            className="min-w-[125px] max-w-[168px]"
                          >
                            <Link
                              href="/budgets"
                              className="block truncate font-medium text-ink transition-colors hover:text-accent"
                              title={row.category}
                            >
                              {row.category}
                            </Link>
                            <div className="truncate text-xs text-ink-tertiary">
                              {row.department === 'General'
                                ? tr(row.department)
                                : row.department}{' '}
                              {tr('· FY')} {row.fiscalYear}
                            </div>
                          </td>
                          <td
                            data-label="Allocated"
                            className="pf-num whitespace-nowrap text-right text-ink-tertiary"
                          >
                            {formatCurrency(row.allocatedCents)}
                          </td>
                          <td
                            data-label="Used"
                            className="pf-num whitespace-nowrap text-right font-medium text-ink"
                          >
                            {formatCurrency(row.spendCents)}
                          </td>
                          <td
                            data-label="Available"
                            className="pf-num whitespace-nowrap text-right text-ink-tertiary"
                          >
                            {formatCurrency(row.availableCents)}
                          </td>
                          <td
                            data-label="Utilization"
                            className="whitespace-nowrap"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="pf-dot-track"
                                aria-label={tr('Utilization {0}%', pct)}
                              >
                                <span className="pf-dot-track-line">
                                  <span
                                    className="pf-dot-track-fill"
                                    style={{
                                      width: `${clampedPos}%`,
                                      backgroundColor: dotColor,
                                    }}
                                  />
                                  <span
                                    className="pf-dot-track-knob"
                                    style={{
                                      left: `${clampedPos}%`,
                                      backgroundColor: dotColor,
                                    }}
                                  />
                                </span>
                              </span>
                              <span className="pf-num text-xs text-ink-tertiary">
                                {pct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-line px-6 py-10 text-center">
                <p className="text-sm text-ink-tertiary">
                  {tr('No budgets configured yet for this workspace.')}
                </p>
                <Link href="/budgets" className="pf-btn pf-btn-primary mt-3">
                  {tr('Configure budgets')}
                </Link>
              </div>
            )
          ) : d.recentRequests?.length ? (
            <div className="pf-records pf-records-lines overflow-x-auto">
              <table className="pf-table">
                <thead>
                  <tr>
                    <th>{tr('Request')}</th>
                    <th>{tr('Owner')}</th>
                    <th>{tr('Status')}</th>
                    <th className="text-right">{tr('Created')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recentRequests.map((r: any) => (
                    <tr key={r.id}>
                      <td data-label="Request">
                        <Link
                          href={`/requests/${r.id}`}
                          className="font-medium text-ink transition-colors hover:text-accent"
                        >
                          {r.title}
                        </Link>
                        <div className="text-xs text-ink-tertiary">
                          {r.department?.name}
                        </div>
                      </td>
                      <td
                        data-label="Owner"
                        className="whitespace-nowrap text-ink-tertiary"
                      >
                        {r.requester?.name}
                      </td>
                      <td data-label="Status">
                        <StatusBadge value={r.status} />
                      </td>
                      <td
                        data-label="Created"
                        className="pf-num whitespace-nowrap text-right text-ink-tertiary"
                      >
                        {formatDate(r.createdAt, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-line px-6 py-10 text-center">
              <p className="text-sm text-ink-tertiary">
                {role === 'FINANCE'
                  ? tr('Invoice & 3-way match control is your primary queue.')
                  : tr('No requests are currently visible in this workspace.')}
              </p>
              <Link
                href={copy.primaryHref}
                className="pf-btn pf-btn-primary mt-3"
              >
                {tr(copy.primaryLabel)}
              </Link>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="pf-panel flex-1 p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-md font-medium tracking-[-0.015em] text-ink">
                  {isEmployee ? tr('Active Budgets') : tr('Invoice breakdown')}
                </h2>
                <p className="mt-0.5 text-xs text-ink-tertiary">
                  {isEmployee
                    ? tr('Select a valid budget when creating a new request')
                    : tr('Select an invoice to see its details')}
                </p>
              </div>

              {!isEmployee ? (
                <div
                  className="pf-seg"
                  role="group"
                  aria-label={tr('Filter invoices by audit status')}
                >
                  {(
                    [
                      ['ALL', tr('All ({0})', invoiceItems.length)],
                      ['FLAGGED', tr('Flagged ({0})', flaggedCount)],
                      ['CLEAN', tr('Clean ({0})', cleanCount)],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`pf-seg-btn ${
                        invoiceFilter === key ? 'is-active' : ''
                      }`}
                      onClick={() => {
                        setInvoiceFilter(key);
                        setSelectedInvoiceId(null);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {isEmployee ? (
              <div className="mt-4 flex flex-col justify-between gap-4 rounded-md bg-subtle p-4">
                <p className="text-sm text-ink-tertiary">
                  {tr('You have')}{' '}
                  <strong className="text-ink">
                    {d.metrics.visibleRequests ?? 0}
                  </strong>{' '}
                  {tr('tracked requests across')}{' '}
                  <strong className="text-ink">
                    {d.metrics.budgetCount ?? 0}
                  </strong>{' '}
                  {tr(
                    'active budgets. Approved requests automatically move to Procurement for supplier quoting.',
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/requests/new" className="pf-btn pf-btn-primary">
                    {tr('Create purchase request')}
                  </Link>
                  <Link
                    href="/budgets"
                    className="pf-btn border-line bg-transparent text-ink hover:border-line"
                  >
                    {tr('Browse budgets')}
                  </Link>
                </div>
              </div>
            ) : (
              <InvoiceAuditChart
                items={filteredInvoices}
                selectedId={selectedInvoiceId}
                onSelect={setSelectedInvoiceId}
                onOpenInvoice={(id) =>
                  router.push(
                    `/three-way-match?invoice=${encodeURIComponent(id)}`,
                  )
                }
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
