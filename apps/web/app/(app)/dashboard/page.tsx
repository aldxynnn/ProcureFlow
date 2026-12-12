'use client';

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
    title: 'Procurement Dashboard',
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

function formatCompactCount(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return new Intl.NumberFormat('en-US').format(val);
}

function formatCompactIdr(cents: number): string {
  const idr = cents / 100;
  if (idr >= 1_000_000_000) return `Rp${(idr / 1_000_000_000).toFixed(1)}B`;
  if (idr >= 1_000_000) return `Rp${(idr / 1_000_000).toFixed(0)}M`;
  if (idr >= 1_000) return `Rp${(idr / 1_000).toFixed(0)}K`;
  return `Rp${Math.round(idr)}`;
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
  if (!items.length) {
    return (
      <div className="flex h-[184px] flex-col items-center justify-center rounded-md border border-dashed border-white/15 px-5 text-center">
        <p className="text-sm text-ink-darkMuted">
          No invoices match this filter yet.
        </p>
      </div>
    );
  }

  const maxAmount = Math.max(...items.map((s) => s.totalCents), 1);
  const selected = items.find((i) => i.id === selectedId) ?? items[0];

  return (
    <div>
      {/* Interactive Bar Plot (100% Real Tenant Invoices) */}
      <div
        className="mt-2 grid h-[156px] items-end gap-2.5 border-b border-white/10 pb-2 pt-3"
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
        role="listbox"
        aria-label="Recent invoices by amount and audit status"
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
              className="group flex h-full min-w-0 flex-col items-center justify-end gap-1.5 border-0 bg-transparent p-0 text-left focus-visible:outline-none"
            >
              <span className="pf-num text-xs text-ink-darkMuted transition-colors group-hover:text-ink-dark">
                {formatCompactIdr(item.totalCents)}
              </span>

              <div className="relative flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-sm transition-opacity"
                  style={{
                    height: `${heightPct}%`,
                    opacity: isSelected ? 1 : 0.72,
                    background: item.flagged
                      ? 'linear-gradient(180deg, oklch(0.618 0.195 14 / 0.65) 0%, oklch(0.618 0.195 14 / 0.14) 100%)'
                      : 'linear-gradient(180deg, oklch(0.84 0.006 255 / 0.42) 0%, oklch(0.32 0.008 255 / 0.16) 100%)',
                    borderTop: item.flagged
                      ? '2.5px solid var(--accent)'
                      : '2.5px solid var(--success-on-dark)',
                    boxShadow: isSelected
                      ? 'inset 0 0 0 1px oklch(1 0 0 / 0.24)'
                      : 'none',
                  }}
                />
              </div>

              <span
                className={`pf-mono w-full truncate text-center text-xs ${
                  isSelected
                    ? 'font-semibold text-ink-dark'
                    : 'text-ink-darkMuted'
                }`}
              >
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Crisp Interactive Detail Strip for Selected Bar */}
      {selected ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-white/[0.04] px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pf-mono text-xs font-semibold text-ink-dark">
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
                  ? `Risk ${selected.riskScore}/100`
                  : selected.matchStatus.replaceAll('_', ' ')}
              </span>
            </div>
            <div className="mt-0.5 truncate text-xs text-ink-darkMuted">
              {selected.vendorName} ·{' '}
              <span className="pf-num text-ink-dark">
                {formatCurrency(selected.totalCents)}
              </span>
            </div>
          </div>

          <Link
            href={`/three-way-match?invoice=${encodeURIComponent(selected.id)}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-ink-dark transition-colors hover:border-white/30"
          >
            <span>Inspect</span>
            <ChevronRightIcon size={13} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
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
        department: b.department?.name ?? 'General',
        fiscalYear: b.fiscalYear,
        spendCents: spend,
        allocatedCents: allocated,
        availableCents: Math.max(0, allocated - spend),
        utilizationPct: allocated
          ? Math.min(100, Math.round((spend / allocated) * 100))
          : 0,
      };
    });
  }, [d]);

  // Real Key Suppliers (server analytics OR live derivation from api.orders)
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
      const vName = po.vendor?.displayName ?? 'Vendor';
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
        Math.round(((v.spendCents > 0 ? v.spendCents : v.orders) / total) * 100),
      ),
      spendCents: v.spendCents,
      orders: v.orders,
    }));

    const rest = sorted.slice(3);
    if (rest.length > 0) {
      const used = top3.reduce((s, x) => s + x.sharePct, 0);
      top3.push({
        id: 'others',
        label: 'Others',
        fullName: `${rest.length} other suppliers`,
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
  }, [d, fallbackOrders.data]);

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
        vendorName: row.vendor?.displayName ?? 'Unknown vendor',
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
  }, [d, fallbackMatchAudits.data]);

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
          Retry loading dashboard
        </button>
      </div>
    );
  }

  const copy = roleCopy[role] ?? roleCopy.EMPLOYEE;
  const effectiveTableTab = isEmployee ? 'requests' : tableTab;

  const overviewItems = isEmployee
    ? [
        {
          value: formatCompactCount(d.metrics.visibleRequests ?? 0),
          label: 'Total requests',
          sub: 'In your scope',
          tone: 'neutral' as const,
        },
        {
          value: formatCompactCount(d.metrics.pendingApprovals ?? 0),
          label: 'Awaiting approval',
          sub: 'With manager',
          tone:
            (d.metrics.pendingApprovals ?? 0) > 0
              ? ('amber' as const)
              : ('emerald' as const),
        },
        {
          value: formatCompactCount(d.metrics.approvedRequests ?? 0),
          label: 'Approved',
          sub: 'Ready for sourcing',
          tone: 'emerald' as const,
        },
      ]
    : [
        {
          value: formatCompactCount(totalOrdersCount),
          label: 'Purchase orders',
          sub: `${d.metrics.activePurchaseOrders ?? 0} active`,
          tone: 'neutral' as const,
        },
        {
          value: auditHydrating ? '—' : formatCompactIdr(totalInvoiceCents),
          label: 'Audited invoices',
          sub: auditHydrating
            ? 'Loading…'
            : `${invoiceItems.length || d.metrics.invoicesNeedingAttention || 0} records`,
          tone: 'neutral' as const,
        },
        {
          value: auditHydrating ? '—' : `${matchCompliancePct}%`,
          label: '3-Way clean rate',
          sub: auditHydrating
            ? 'Checking…'
            : flaggedCount > 0
              ? `${flaggedCount} flagged`
              : 'All within tolerance',
          tone:
            auditHydrating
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
            label: 'Requests awaiting approval',
            detail: 'Track manager review status',
            count: d.metrics.pendingApprovals ?? 0,
            href: '/requests',
          },
          {
            label: 'Approved requests',
            detail: 'Handed off to procurement team',
            count: d.metrics.approvedRequests ?? 0,
            href: '/requests',
          },
          {
            label: 'Department budgets',
            detail: 'Check available fiscal allocation',
            count: d.metrics.budgetCount ?? 0,
            href: '/budgets',
          },
        ]
      : role === 'MANAGER'
        ? [
            {
              label: 'Team PRs awaiting approval',
              detail: 'Approve or reject direct-report demand',
              count: d.metrics.pendingApprovals ?? 0,
              href: '/requests',
              urgentWhenPositive: true,
            },
            {
              label: 'Draft POs awaiting sign-off',
              detail: 'Review before issuance to suppliers',
              count: d.metrics.pendingPurchaseOrders ?? 0,
              href: '/orders',
              urgentWhenPositive: true,
            },
            {
              label: 'Active team POs',
              detail: 'Issued orders currently in fulfillment',
              count: d.metrics.activePurchaseOrders ?? 0,
              href: '/orders',
            },
          ]
        : role === 'PROCUREMENT'
          ? [
              {
                label: 'Open supplier RFQs',
                detail: 'Collect & evaluate vendor quotations',
                count: d.metrics.openRfqs ?? 0,
                href: '/rfqs',
                urgentWhenPositive: true,
              },
              {
                label: 'Quotes ready for award',
                detail: 'Compare bids and issue POs',
                count: d.metrics.quotesAwaitingAction ?? 0,
                href: '/rfqs',
                urgentWhenPositive: true,
              },
              {
                label: 'POs awaiting goods receipt',
                detail: 'Record deliveries to enable 3-way match',
                count: d.metrics.receiptsDue ?? 0,
                href: '/orders',
                urgentWhenPositive: true,
              },
            ]
              : role === 'FINANCE'
            ? [
                {
                  label: 'Open invoices awaiting review',
                  detail:
                    flaggedCount > 0
                      ? `${flaggedCount} flagged anomalies · resolve before payment`
                      : 'Inspect anomalies and approve verified payables',
                  count: d.metrics.invoicesNeedingAttention ?? 0,
                  href: '/three-way-match',
                  urgentWhenPositive: true,
                },
                {
                  label: 'Draft POs awaiting approval',
                  detail: 'Verify budget commitment',
                  count: d.metrics.pendingPurchaseOrders ?? 0,
                  href: '/orders',
                  urgentWhenPositive: true,
                },
                {
                  label: 'Active fiscal budgets',
                  detail: 'Track committed vs. verified spend',
                  count: d.metrics.budgetCount ?? 0,
                  href: '/budgets',
                },
              ]
            : [
                {
                  label: 'Open invoices awaiting review',
                  detail:
                    flaggedCount > 0
                      ? `${flaggedCount} flagged anomalies · resolve before payment`
                      : 'Resolve overbilling & verify clean payables',
                  count: d.metrics.invoicesNeedingAttention ?? 0,
                  href: '/three-way-match',
                  urgentWhenPositive: true,
                },
                {
                  label: 'Pending PR approvals',
                  detail: 'Demand waiting on manager decision',
                  count: d.metrics.pendingApprovals ?? 0,
                  href: '/requests',
                  urgentWhenPositive: true,
                },
                {
                  label: 'Open RFQs & receipts due',
                  detail: `${d.metrics.openRfqs ?? 0} RFQs · ${d.metrics.receiptsDue ?? 0} deliveries due`,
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
    if (!isEmployee && !hasServerAnalytics) {
      fallbackMatchAudits.refetch();
      fallbackOrders.refetch();
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Clean Command Header: Clear Title & Role Context + Refresh + 1 Primary CTA */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="pf-page-title text-[22px] sm:text-xl md:text-2xl">
            {copy.title}
          </h1>
          <p className="mt-0.5 text-sm text-ink-secondary">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="pf-btn"
            onClick={refreshAll}
            disabled={q.isFetching}
          >
            <RefreshCwIcon
              size={14}
              className={q.isFetching ? 'animate-spin' : ''}
            />
            <span>{q.isFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <Link href={copy.primaryHref} className="pf-btn pf-btn-obsidian">
            <span>{copy.primaryLabel}</span>
            <ChevronRightIcon size={15} />
          </Link>
        </div>
      </header>

      {/* Starter Workspace Guide (Newly Created Tenants) */}
      {starterGuide ? (
        <section className="pf-panel border-accent-border bg-accent-soft p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="pf-eyebrow text-accent-deep">
                Starter workspace ready
              </div>
              <div className="mt-1 text-md font-semibold text-ink">
                {starterGuide.organizationName}{' '}
                <span className="pf-mono text-xs font-normal text-ink-secondary">
                  ({starterGuide.organizationSlug})
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                Sample role accounts share your setup password. Sign out and
                sign in with any account below to verify role boundaries.
              </p>
            </div>

            <button
              type="button"
              className="pf-icon-btn"
              aria-label="Dismiss starter workspace guide"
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
                  {acc.role}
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

      {/* Top Row: 3 Clean, Gimmick-Free Smoked-Graphite Telemetry Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* Card 1: Overview (Real KPIs + Context) */}
        <div className="pf-card-graphite flex min-w-0 flex-col justify-between p-5 xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-medium text-ink-dark">Overview</h2>
              <p className="text-xs text-ink-darkMuted">
                Live operational metrics for your active role scope
              </p>
            </div>
            <Link
              href={isEmployee ? '/requests' : '/orders'}
              className="pf-circle-obsidian-sm"
              aria-label={
                isEmployee ? 'Open purchase requests' : 'Open purchase orders'
              }
            >
              <ArrowUpRightIcon size={14} />
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-4">
            {overviewItems.map((item) => (
              <div key={item.label} className="min-w-0">
                <div className="pf-num text-base font-medium tracking-[-0.03em] text-ink-dark sm:text-xl">
                  {item.value}
                </div>
                <div className="mt-1 text-xs font-medium text-ink-dark">
                  {item.label}
                </div>
                <div className="mt-1">
                  {item.tone === 'neutral' ? (
                    <span className="pf-num block text-xs text-ink-darkMuted">
                      {item.sub}
                    </span>
                  ) : (
                    <span
                      className={`pf-num pf-graphite-chip ${
                        item.tone === 'coral'
                          ? 'pf-graphite-chip-danger'
                          : item.tone === 'amber'
                            ? 'pf-graphite-chip-warning'
                            : 'pf-graphite-chip-success'
                      }`}
                    >
                      {item.sub}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-ink-darkMuted">
            <span>
              {isEmployee
                ? `${d.metrics.budgetCount ?? 0} department budgets active`
                : totalPreventedCents > 0
                  ? 'Flagged overbilling exposure'
                  : '3-Way Match protection status'}
            </span>
            <span
              className={`pf-num pf-graphite-chip ${
                !isEmployee && (totalPreventedCents > 0 || flaggedCount > 0)
                  ? 'pf-graphite-chip-danger'
                  : 'pf-graphite-chip-success'
              }`}
            >
              {isEmployee
                ? 'Active'
                : auditHydrating
                  ? 'Syncing…'
                  : totalPreventedCents > 0
                    ? formatCurrency(totalPreventedCents)
                    : flaggedCount > 0
                      ? `${flaggedCount} exception${flaggedCount === 1 ? '' : 's'} flagged`
                      : 'All audited items clean'}
            </span>
          </div>
        </div>

        {/* Card 2: Action Queue (Direct 1-Click Workflow Entry) */}
        <div className="pf-card-graphite flex min-w-0 flex-col justify-between p-5 xl:col-span-4">
          <div className="mb-3">
            <h2 className="text-base font-medium text-ink-dark">
              Action Queue
            </h2>
            <p className="text-xs text-ink-darkMuted">
              Click any item below to jump straight into pending work
            </p>
          </div>

          <div className="space-y-2">
            {actionQueue.map((item) => {
              const isUrgent = item.urgentWhenPositive && item.count > 0;
              const isClear = item.urgentWhenPositive && item.count === 0;
              return (
                <Link key={item.label} href={item.href} className="pf-action-row">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ink-dark">
                      {item.label}
                    </div>
                    <div className="truncate text-xs text-ink-darkMuted">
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
                    <ChevronRightIcon
                      size={14}
                      className="text-ink-darkMuted"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Card 3: Key Suppliers (100% Real Vendor Spend Share) */}
        <div className="pf-card-graphite flex min-w-0 flex-col justify-between p-5 md:col-span-2 xl:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-medium text-ink-dark">
                {isEmployee ? 'Workflow Steps' : 'Key Suppliers'}
              </h2>
              <div className="pf-num mt-0.5 truncate text-xs text-ink-darkMuted">
                {isEmployee ? (
                  'Standard request lifecycle'
                ) : activeSupplier ? (
                  <>
                    <span className="font-medium text-ink-dark">
                      {activeSupplier.fullName}
                    </span>{' '}
                    · {activeSupplier.orders} POs
                  </>
                ) : (
                  `${d.metrics.vendorCount ?? 0} active suppliers`
                )}
              </div>
            </div>

            <Link
              href={isEmployee ? '/requests/new' : '/vendors'}
              className="pf-circle-obsidian-sm"
              aria-label={isEmployee ? 'Create request' : 'View all suppliers'}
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
                    className="flex h-full min-w-0 flex-col justify-end border-0 bg-transparent p-0 text-left focus-visible:outline-none"
                  >
                    <div className="pf-num mb-1 text-base font-medium leading-none text-ink-dark">
                      {sup.sharePct}%
                    </div>
                    <div
                      className="relative flex w-full flex-col justify-end overflow-hidden rounded-sm px-1.5 pb-1.5 transition-opacity"
                      style={{
                        height: `${barPct}%`,
                        opacity: isFocused ? 1 : 0.84,
                        background: isAccent
                          ? 'linear-gradient(180deg, oklch(0.618 0.195 14 / 0.28) 0%, oklch(0.618 0.195 14 / 0.90) 100%)'
                          : 'linear-gradient(180deg, oklch(0.95 0.004 255 / 0.62) 0%, oklch(0.55 0.006 255 / 0.22) 100%)',
                        borderTop: isAccent
                          ? '2px solid var(--accent)'
                          : '2px solid oklch(0.98 0.002 255 / 0.85)',
                      }}
                    >
                      <span className="truncate text-xs font-medium text-ink-dark">
                        {sup.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : isEmployee ? (
            <ol className="mt-4 space-y-2 text-xs text-ink-darkMuted">
              <li className="flex items-center justify-between rounded-sm bg-white/[0.06] px-3 py-2">
                <span className="font-medium text-ink-dark">
                  1. Submit request
                </span>
                <span>Line items &amp; budget</span>
              </li>
              <li className="flex items-center justify-between rounded-sm bg-white/[0.06] px-3 py-2">
                <span className="font-medium text-ink-dark">
                  2. Manager approval
                </span>
                <span>Policy check</span>
              </li>
              <li className="flex items-center justify-between rounded-sm bg-white/[0.06] px-3 py-2">
                <span className="font-medium text-ink-dark">
                  3. Sourcing &amp; PO
                </span>
                <span>Fulfillment</span>
              </li>
            </ol>
          ) : (
            <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-white/20 p-4 text-center">
              <p className="text-xs text-ink-darkMuted">
                No supplier spend recorded yet.
              </p>
              <Link
                href="/vendors"
                className="mt-2 text-xs font-semibold text-ink-dark underline"
              >
                Open supplier register
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Analytical Bento: 2-Column Deep Matte Obsidian Panels */}
      <section className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.44fr)_minmax(0,1fr)]">
        {/* Left Deep Obsidian Panel: Real Budget Utilization & Recent Requests */}
        <div className="pf-card-obsidian flex min-w-0 flex-col overflow-hidden p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-md font-medium tracking-[-0.015em] text-ink-dark">
                {effectiveTableTab === 'budgets'
                  ? 'Budget & Spend Control'
                  : 'Recent Purchase Requests'}
              </h2>
              <p className="mt-0.5 text-xs text-ink-darkMuted">
                {effectiveTableTab === 'budgets'
                  ? 'Verified + committed spend against fiscal department allocations'
                  : 'Latest purchase requests visible in your role scope'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!isEmployee ? (
                <div
                  className="pf-dark-seg"
                  role="tablist"
                  aria-label="Dashboard table view"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableTab === 'budgets'}
                    className={`pf-dark-seg-btn ${
                      effectiveTableTab === 'budgets' ? 'is-active' : ''
                    }`}
                    onClick={() => setTableTab('budgets')}
                  >
                    Budgets
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableTab === 'requests'}
                    className={`pf-dark-seg-btn ${
                      effectiveTableTab === 'requests' ? 'is-active' : ''
                    }`}
                    onClick={() => setTableTab('requests')}
                  >
                    Requests
                  </button>
                </div>
              ) : null}

              <Link
                href={effectiveTableTab === 'budgets' ? '/budgets' : '/requests'}
                className="pf-dark-seg-btn"
              >
                View all
              </Link>
            </div>
          </div>

          {effectiveTableTab === 'budgets' ? (
            budgetRows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="pf-dark-table">
                  <thead>
                    <tr>
                      <th>Budget</th>
                      <th className="text-right">Allocated</th>
                      <th className="text-right">Used</th>
                      <th className="text-right">Available</th>
                      <th>Utilization</th>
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
                          <td className="min-w-[125px] max-w-[168px]">
                            <Link
                              href="/budgets"
                              className="block truncate font-medium text-ink-dark transition-colors hover:text-accent"
                              title={row.category}
                            >
                              {row.category}
                            </Link>
                            <div className="truncate text-xs text-ink-darkMuted">
                              {row.department} · FY {row.fiscalYear}
                            </div>
                          </td>
                          <td className="pf-num whitespace-nowrap text-right text-ink-darkMuted">
                            {formatCurrency(row.allocatedCents)}
                          </td>
                          <td className="pf-num whitespace-nowrap text-right font-medium text-ink-dark">
                            {formatCurrency(row.spendCents)}
                          </td>
                          <td className="pf-num whitespace-nowrap text-right text-ink-darkMuted">
                            {formatCurrency(row.availableCents)}
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span
                                className="pf-dot-track"
                                aria-label={`Utilization ${pct}%`}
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
                              <span className="pf-num text-xs text-ink-darkMuted">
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
              <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-white/15 px-6 py-10 text-center">
                <p className="text-sm text-ink-darkMuted">
                  No budgets configured yet for this workspace.
                </p>
                <Link href="/budgets" className="pf-btn pf-btn-primary mt-3">
                  Configure budgets
                </Link>
              </div>
            )
          ) : d.recentRequests?.length ? (
            <div className="overflow-x-auto">
              <table className="pf-dark-table">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Owner</th>
                    <th>Status</th>
                    <th className="text-right">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recentRequests.map((r: any) => (
                    <tr key={r.id}>
                      <td>
                        <Link
                          href={`/requests/${r.id}`}
                          className="font-medium text-ink-dark transition-colors hover:text-accent"
                        >
                          {r.title}
                        </Link>
                        <div className="text-xs text-ink-darkMuted">
                          {r.department?.name}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-ink-darkMuted">
                        {r.requester?.name}
                      </td>
                      <td>
                        <StatusBadge value={r.status} />
                      </td>
                      <td className="pf-num whitespace-nowrap text-right text-ink-darkMuted">
                        {formatDate(r.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-white/15 px-6 py-10 text-center">
              <p className="text-sm text-ink-darkMuted">
                {role === 'FINANCE'
                  ? 'Invoice & 3-way match control is your primary queue.'
                  : 'No requests are currently visible in this workspace.'}
              </p>
              <Link
                href={copy.primaryHref}
                className="pf-btn pf-btn-primary mt-3"
              >
                {copy.primaryLabel}
              </Link>
            </div>
          )}
        </div>

        {/* Right Column: Real Interactive Invoice Audit Chart + Contextual Action Banner */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="pf-card-obsidian flex-1 p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-md font-medium tracking-[-0.015em] text-ink-dark">
                  {isEmployee ? 'Active Budgets' : 'Invoice Audit Overview'}
                </h2>
                <p className="mt-0.5 text-xs text-ink-darkMuted">
                  {isEmployee
                    ? 'Select a valid budget when creating a new request'
                    : 'Click any invoice bar to open its 3-way match breakdown'}
                </p>
              </div>

              {!isEmployee ? (
                <div
                  className="pf-dark-seg"
                  role="group"
                  aria-label="Filter invoices by audit status"
                >
                  {(
                    [
                      ['ALL', `All (${invoiceItems.length})`],
                      ['FLAGGED', `Flagged (${flaggedCount})`],
                      ['CLEAN', `Clean (${cleanCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`pf-dark-seg-btn ${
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
              <div className="mt-4 flex flex-col justify-between gap-4 rounded-md bg-white/[0.04] p-4">
                <p className="text-sm text-ink-darkMuted">
                  You have{' '}
                  <strong className="text-ink-dark">
                    {d.metrics.visibleRequests ?? 0}
                  </strong>{' '}
                  tracked requests across{' '}
                  <strong className="text-ink-dark">
                    {d.metrics.budgetCount ?? 0}
                  </strong>{' '}
                  active budgets. Approved requests automatically move to
                  Procurement for supplier quoting.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/requests/new" className="pf-btn pf-btn-primary">
                    Create purchase request
                  </Link>
                  <Link
                    href="/budgets"
                    className="pf-btn border-white/15 bg-transparent text-ink-dark hover:border-white/30"
                  >
                    Browse budgets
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

          {/* Contextual Action Strip (Real Exposure / Next Step — Zero Gimmick) */}
          <div className="pf-cta-obsidian flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-ink-dark">
                {!isEmployee && totalPreventedCents > 0
                  ? `${formatCurrency(totalPreventedCents)} potential overbilling flagged`
                  : copy.primaryLabel}
              </div>
              <p className="mt-0.5 text-xs text-ink-darkMuted">
                {!isEmployee && totalPreventedCents > 0
                  ? `${flaggedCount} invoice exception${flaggedCount === 1 ? '' : 's'} ready for 3-way reconciliation`
                  : copy.subtitle}
              </p>
            </div>
            <Link
              href={
                !isEmployee && totalPreventedCents > 0
                  ? '/three-way-match'
                  : copy.primaryHref
              }
              className="pf-btn border-white/15 bg-obsidian text-ink-dark hover:border-white/30"
            >
              {!isEmployee && totalPreventedCents > 0
                ? 'Review Exceptions'
                : copy.primaryLabel}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
