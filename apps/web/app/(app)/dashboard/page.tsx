'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { STARTER_WORKSPACE_KEY } from '../../../lib/auth';
import { api, type StarterAccount } from '../../../lib/api';
import { StatusBadge } from '../../../components/badge';
import { ErrorNotice } from '../../../components/notice';
import {
  ArrowUpRightIcon,
  DownloadIcon,
  MoreIcon,
  RefreshCwIcon,
  SearchIcon,
  ShareIcon,
  XIcon,
} from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

const roleCopy: Record<
  string,
  {
    title: string;
    ctaText: string;
    ctaHref: string;
    ctaLabel: string;
  }
> = {
  EMPLOYEE: {
    title: 'My procurement requests',
    ctaText: 'Need tools or services? Submit a tracked purchase request',
    ctaHref: '/requests/new',
    ctaLabel: 'New Request',
  },
  MANAGER: {
    title: 'Approval workspace',
    ctaText: 'Review pending team requests and eligible purchase orders',
    ctaHref: '/requests',
    ctaLabel: 'Open Queue',
  },
  PROCUREMENT: {
    title: 'Sourcing workspace',
    ctaText: 'Advance approved requests into supplier RFQs and POs',
    ctaHref: '/rfqs',
    ctaLabel: 'Open Sourcing',
  },
  FINANCE: {
    title: 'Finance workspace',
    ctaText: 'Inspect invoice discrepancies with 3-Way Match & Audit',
    ctaHref: '/three-way-match',
    ctaLabel: 'Open Audit',
  },
  ADMIN: {
    title: 'Procurement Dashboard',
    ctaText: 'Inspect invoice discrepancies with 3-Way Match & Audit',
    ctaHref: '/three-way-match',
    ctaLabel: 'Open Audit',
  },
};

type StarterGuide = {
  organizationName: string;
  organizationSlug: string;
  starterAccounts: StarterAccount[];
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

function MiniSparkline({
  points,
  tone,
}: {
  points: number[];
  tone: 'coral' | 'emerald';
}) {
  const w = 152;
  const h = 44;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = Math.max(max - min, 1);

  const coords = points.map((p, idx) => {
    const x = (idx / Math.max(points.length - 1, 1)) * (w - 8) + 4;
    const y = h - 6 - ((p - min) / span) * (h - 14);
    return { x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`;
  const strokeColor =
    tone === 'coral' ? 'var(--danger-on-dark)' : 'var(--success-on-dark)';
  const gradId = `pf-spark-${tone}`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="mt-3 h-11 w-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Subtle vertical grid lines */}
      {[20, 44, 68, 92, 116, 140].map((x) => (
        <line
          key={x}
          x1={x}
          y1="4"
          x2={x}
          y2={h - 2}
          stroke="currentColor"
          strokeOpacity="0.12"
          strokeDasharray="2 2"
        />
      ))}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.88"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={coords
          .slice(Math.floor(coords.length / 2))
          .map(
            (c, i) =>
              `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`,
          )
          .join(' ')}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SupplyMapBackdrop({
  hubs,
}: {
  hubs: Array<{ region: string; count: number; code: string }>;
}) {
  const firstHub = hubs[0] ?? { region: 'Jakarta HQ', count: 3, code: 'JKT' };
  const secondHub = hubs[1] ?? {
    region: 'Surabaya & Java',
    count: 2,
    code: 'SUB',
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 hidden overflow-hidden rounded-lg xl:block"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1000 360"
        fill="none"
        className="h-full w-full object-cover opacity-90"
        preserveAspectRatio="xMidYMid slice"
      >
        {/* Refined subtle archipelago / regional supply-corridor silhouettes */}
        <path
          d="M275 88 C302 74, 340 72, 368 88 C394 104, 420 132, 424 156 C428 176, 404 188, 378 182 C348 174, 314 156, 288 134 C268 118, 258 98, 275 88 Z"
          fill="var(--map-land)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M408 192 C442 184, 490 192, 536 204 C570 212, 602 222, 610 234 C614 244, 592 252, 560 248 C516 242, 464 232, 422 216 C402 208, 396 196, 408 192 Z"
          fill="var(--map-hotspot)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M482 118 C506 94, 548 86, 582 98 C606 108, 622 134, 616 160 C610 184, 582 194, 550 188 C518 182, 488 168, 478 148 C472 136, 474 126, 482 118 Z"
          fill="var(--map-hotspot-strong)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M628 124 C646 112, 672 116, 686 134 C698 150, 692 178, 676 194 C662 206, 640 202, 632 184 C624 166, 618 136, 628 124 Z"
          fill="var(--map-hotspot)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M618 236 C650 232, 696 238, 734 250 C744 254, 738 266, 718 266 C684 266, 642 258, 616 248 C608 244, 610 238, 618 236 Z"
          fill="var(--map-land)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M726 158 C762 142, 816 146, 858 168 C886 184, 902 210, 888 228 C872 242, 826 236, 786 218 C752 204, 722 190, 718 174 C716 166, 720 162, 726 158 Z"
          fill="var(--map-land)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M366 44 C402 32, 452 34, 488 52 C504 60, 502 78, 482 88 C452 98, 404 90, 374 74 C358 64, 354 50, 366 44 Z"
          fill="var(--map-land)"
          stroke="var(--map-stroke)"
          strokeWidth="1.4"
        />

        {/* Regional supply cluster pins */}
        {[
          { cx: 472, cy: 204, r: 5 },
          { cx: 510, cy: 196, r: 6 },
          { cx: 534, cy: 214, r: 5 },
          { cx: 545, cy: 156, r: 7 },
          { cx: 572, cy: 148, r: 5 },
          { cx: 590, cy: 170, r: 4.5 },
          { cx: 650, cy: 162, r: 5 },
        ].map((pin, idx) => (
          <g key={idx}>
            <circle
              cx={pin.cx}
              cy={pin.cy}
              r={pin.r + 5}
              fill="var(--accent)"
              fillOpacity="0.16"
            />
            <circle
              cx={pin.cx}
              cy={pin.cy}
              r={pin.r}
              fill="var(--surface-obsidian)"
              stroke="var(--bg-surface)"
              strokeWidth="1.5"
            />
            <circle
              cx={pin.cx}
              cy={pin.cy}
              r={Math.max(1.8, pin.r * 0.35)}
              fill="var(--accent)"
            />
          </g>
        ))}

        {/* Connecting leader stems to floating callouts */}
        <line
          x1="472"
          y1="198"
          x2="472"
          y2="132"
          stroke="var(--accent)"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
        <line
          x1="545"
          y1="148"
          x2="545"
          y2="92"
          stroke="var(--accent)"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
      </svg>

      {/* Floating Regional Callouts (Quantix Map Labels) */}
      <div className="pf-map-callout absolute left-[42%] top-[78px]">
        <span className="pf-num text-xs font-semibold text-ink">
          {firstHub.count} Suppliers
        </span>
        <span className="text-xs text-ink-tertiary">{firstHub.region}</span>
      </div>

      <div className="pf-map-callout absolute left-[52%] top-[36px]">
        <span className="pf-num text-xs font-semibold text-ink">
          {secondHub.count} Suppliers
        </span>
        <span className="text-xs text-ink-tertiary">{secondHub.region}</span>
      </div>
    </div>
  );
}

function InvoiceComboChart({
  series,
}: {
  series: Array<{ label: string; amountCents: number; variancePct: number }>;
}) {
  const safeSeries = series.length
    ? series
    : [
        { label: 'Jan', amountCents: 18000000000, variancePct: 2.1 },
        { label: 'Feb', amountCents: 11000000000, variancePct: 1.6 },
        { label: 'Mar', amountCents: 21000000000, variancePct: 2.8 },
        { label: 'Apr', amountCents: 14000000000, variancePct: 1.9 },
        { label: 'May', amountCents: 17500000000, variancePct: 2.4 },
        { label: 'Jun', amountCents: 9500000000, variancePct: 4.1 },
        { label: 'Jul', amountCents: 13500000000, variancePct: 1.8 },
        { label: 'Aug', amountCents: 20500000000, variancePct: 2.6 },
      ];

  const maxAmount = Math.max(...safeSeries.map((s) => s.amountCents), 1);
  const maxVar = Math.max(...safeSeries.map((s) => s.variancePct), 5);
  const peakIdx = safeSeries.reduce(
    (best, cur, i, arr) => (cur.variancePct > arr[best].variancePct ? i : best),
    0,
  );

  const chartW = 420;
  const chartH = 162;
  const padLeft = 56;
  const padRight = 10;
  const padTop = 24;
  const padBottom = 24;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const slotW = plotW / safeSeries.length;
  const barW = Math.min(34, slotW * 0.66);

  const lineCoords = safeSeries.map((item, idx) => {
    const cx = padLeft + idx * slotW + slotW / 2;
    const cy = padTop + plotH - (item.variancePct / maxVar) * (plotH * 0.86);
    return { cx, cy, ...item };
  });

  const lineD = lineCoords
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`)
    .join(' ');

  const ticks = [1, 0.66, 0.33, 0];

  return (
    <svg
      viewBox={`0 0 ${chartW} ${chartH}`}
      className="h-[184px] w-full"
      role="img"
      aria-label="Invoice volume and variance percentage chart"
    >
      <defs>
        <linearGradient id="pf-bar-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--ink-on-dark-muted)" stopOpacity="0.62" />
          <stop offset="100%" stopColor="var(--surface-obsidian)" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="pf-bar-grad-peak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.72" />
          <stop offset="100%" stopColor="var(--surface-obsidian)" stopOpacity="0.16" />
        </linearGradient>
      </defs>

      {/* Horizontal grid & Y axis */}
      {ticks.map((t, idx) => {
        const y = padTop + (1 - t) * plotH;
        return (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={y}
              x2={chartW - padRight}
              y2={y}
              stroke="white"
              strokeOpacity="0.07"
            />
            <text
              x={padLeft - 8}
              y={y + 4}
              textAnchor="end"
              fill="var(--ink-on-dark-muted)"
              fontSize="12"
              className="pf-num"
            >
              {t === 0 ? 'Rp0' : formatCompactIdr(maxAmount * t)}
            </text>
          </g>
        );
      })}

      {/* Translucent gradient vertical bars with coral top caps */}
      {safeSeries.map((item, idx) => {
        const barH = Math.max(8, (item.amountCents / maxAmount) * plotH);
        const x = padLeft + idx * slotW + (slotW - barW) / 2;
        const y = padTop + plotH - barH;
        const isPeak = idx === peakIdx;
        return (
          <g key={item.label}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx="4"
              fill={isPeak ? 'url(#pf-bar-grad-peak)' : 'url(#pf-bar-grad)'}
            />
            <rect
              x={x}
              y={y}
              width={barW}
              height="2.5"
              rx="1.25"
              fill="var(--accent)"
              fillOpacity={isPeak ? '1' : '0.78'}
            />
            <text
              x={x + barW / 2}
              y={chartH - 5}
              textAnchor="middle"
              fill="var(--ink-on-dark-muted)"
              fontSize="12"
            >
              {item.label}
            </text>
          </g>
        );
      })}

      {/* Crisp white variance overlay line */}
      <path
        d={lineD}
        fill="none"
        stroke="var(--ink-on-dark)"
        strokeWidth="1.5"
        strokeOpacity="0.88"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Highlighted peak node + callout */}
      {lineCoords[peakIdx] ? (
        <g>
          <circle
            cx={lineCoords[peakIdx].cx}
            cy={lineCoords[peakIdx].cy}
            r="4"
            fill="var(--ink-on-dark)"
            stroke="var(--surface-obsidian)"
            strokeWidth="2"
          />
          <text
            x={lineCoords[peakIdx].cx}
            y={Math.max(13, lineCoords[peakIdx].cy - 10)}
            textAnchor="middle"
            fill="var(--ink-on-dark)"
            fontSize="12"
            fontWeight="600"
            className="pf-num"
          >
            {lineCoords[peakIdx].variancePct.toFixed(1)}%
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export default function DashboardPage() {
  const [starterGuide, setStarterGuide] = useState<StarterGuide | null>(null);
  const [tableTab, setTableTab] = useState<'categories' | 'requests'>(
    'categories',
  );
  const [chartWindow, setChartWindow] = useState<'All' | 'Monthly' | 'Yearly'>(
    'Yearly',
  );

  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.dashboard,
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

  const d = q.data;
  const isEmployee = d?.role === 'EMPLOYEE';

  const effectiveTableTab = isEmployee ? 'requests' : tableTab;

  const filteredSeries = useMemo(() => {
    const raw: Array<{
      label: string;
      amountCents: number;
      variancePct: number;
    }> = d?.analytics?.invoiceSeries ?? [];
    if (chartWindow === 'Monthly') return raw.slice(-6);
    if (chartWindow === 'All') return raw;
    return raw;
  }, [d?.analytics?.invoiceSeries, chartWindow]);

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="pf-skeleton h-11 w-72" />
          <div className="pf-skeleton h-10 w-44 rounded-full" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,390px)_1fr_minmax(0,320px)]">
          <div className="space-y-4">
            <div className="pf-skeleton h-36 rounded-lg" />
            <div className="grid grid-cols-2 gap-4">
              <div className="pf-skeleton h-36 rounded-lg" />
              <div className="pf-skeleton h-36 rounded-lg" />
            </div>
          </div>
          <div className="hidden lg:block" />
          <div className="pf-skeleton h-52 self-end rounded-lg" />
        </div>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
          <div className="pf-skeleton h-72 rounded-lg" />
          <div className="pf-skeleton h-72 rounded-lg" />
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

  const copy = roleCopy[d.role] ?? roleCopy.EMPLOYEE;
  const analytics = d.analytics ?? {};
  const spendCategories: any[] = analytics.spendByCategory ?? [];
  const keySuppliers: Array<{
    label: string;
    sharePct: number;
    spendCents: number;
    orders: number;
    highlight?: boolean;
  }> = analytics.keySuppliers ?? [];

  const overviewItems = isEmployee
    ? [
        {
          value: formatCompactCount(d.metrics.visibleRequests ?? 0),
          label: 'My requests',
          delta: '+100%',
          tone: 'emerald' as const,
        },
        {
          value: formatCompactCount(d.metrics.pendingApprovals ?? 0),
          label: 'Pending approval',
          delta: 'Review',
          tone: 'amber' as const,
        },
        {
          value: formatCompactCount(d.metrics.approvedRequests ?? 0),
          label: 'Approved',
          delta: 'Ready',
          tone: 'emerald' as const,
        },
      ]
    : [
        {
          value: formatCompactCount(
            analytics.totalOrders ?? d.metrics.activePurchaseOrders ?? 0,
          ),
          label: 'Total orders',
          delta: `↑${Math.max(1, d.metrics.activePurchaseOrders ?? 0)}`,
          tone: 'emerald' as const,
        },
        {
          value: formatCompactCount(
            analytics.totalQuantityOrdered ?? d.metrics.visibleRequests ?? 0,
          ),
          label: 'Qty ordered',
          delta: `↑${Math.max(1, d.metrics.budgetCount ?? 0)}`,
          tone: 'emerald' as const,
        },
        {
          value: `${analytics.matchCompliancePct ?? 100}%`,
          label: 'Match rate',
          delta:
            (d.metrics.invoicesNeedingAttention ?? 0) > 0
              ? `↓${d.metrics.invoicesNeedingAttention}`
              : 'OK',
          tone:
            (d.metrics.invoicesNeedingAttention ?? 0) > 0
              ? ('coral' as const)
              : ('emerald' as const),
        },
      ];

  const poTotalVal = Math.max(
    1,
    analytics.totalOrders ?? d.metrics.activePurchaseOrders ?? 1,
  );
  const prTotalVal = Math.max(
    1,
    d.role === 'FINANCE'
      ? d.metrics.invoicesNeedingAttention ?? 1
      : d.metrics.visibleRequests ?? 1,
  );

  const poCard = isEmployee
    ? {
        title: 'Awaiting Approval',
        value: d.metrics.pendingApprovals ?? 0,
        delta: 'In queue',
        href: '/requests',
        tone: 'coral' as const,
        spark: [0.55, 0.72, 0.62, 0.85, 0.78, 0.94, 0.88, 1].map((f) =>
          Math.max(1, Math.round(Math.max(2, d.metrics.pendingApprovals ?? 2) * f)),
        ),
      }
    : {
        title: 'PO Count',
        value: analytics.totalOrders ?? d.metrics.activePurchaseOrders ?? 0,
        delta: `${d.metrics.activePurchaseOrders ?? 0} open`,
        href: '/orders',
        tone: 'coral' as const,
        spark: [0.52, 0.68, 0.61, 0.84, 0.91, 0.78, 0.86, 0.74].map((f) =>
          Math.max(1, Math.round(poTotalVal * f)),
        ),
      };

  const prCard =
    d.role === 'FINANCE'
      ? {
          title: 'Invoices Queue',
          value: d.metrics.invoicesNeedingAttention ?? 0,
          delta: `${analytics.totalInvoiceCount ?? 0} total`,
          href: '/invoices',
          tone: 'emerald' as const,
          spark: [0.48, 0.64, 0.56, 0.72, 0.68, 0.82, 0.88, 0.96].map((f) =>
            Math.max(1, Math.round(prTotalVal * f)),
          ),
        }
      : {
          title: 'PR Count',
          value: d.metrics.visibleRequests ?? 0,
          delta: `+${d.metrics.approvedRequests ?? 0} ok`,
          href: '/requests',
          tone: 'emerald' as const,
          spark: [0.46, 0.62, 0.74, 0.58, 0.71, 0.84, 0.89, 1].map((f) =>
            Math.max(1, Math.round(prTotalVal * f)),
          ),
        };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Quantix Command Header Row */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <button
            type="button"
            className="pf-circle-obsidian"
            aria-label="Search workspace"
            title="Search workspace (⌘K)"
            onClick={() => window.dispatchEvent(new Event('pf:open-search'))}
          >
            <SearchIcon size={17} />
          </button>

          <h1 className="pf-page-title text-[22px] sm:text-xl md:text-2xl">
            {copy.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="pf-btn pf-btn-obsidian"
            onClick={() => q.refetch()}
            disabled={q.isFetching}
          >
            <span>{q.isFetching ? 'Refreshing…' : 'Refresh'}</span>
            <RefreshCwIcon
              size={14}
              className={q.isFetching ? 'animate-spin' : ''}
            />
          </button>

          <Link
            href={copy.ctaHref}
            className="pf-circle-obsidian"
            aria-label={copy.ctaLabel}
            title={copy.ctaLabel}
          >
            <DownloadIcon size={16} />
          </Link>

          <Link
            href={isEmployee ? '/budgets' : '/audit'}
            className="pf-circle-obsidian"
            aria-label={isEmployee ? 'View budgets' : 'Open audit trail'}
            title={isEmployee ? 'View budgets' : 'Open audit trail'}
          >
            <ShareIcon size={16} />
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

      {/* Upper Hero Band: Architectural Map Backdrop + Floating Smoked-Graphite Modules */}
      <section className="relative py-1">
        {!isEmployee ? (
          <SupplyMapBackdrop hubs={analytics.regionalHubs ?? []} />
        ) : null}

        <div className="relative z-10 grid items-end gap-4 lg:grid-cols-[minmax(0,400px)_1fr_minmax(0,356px)]">
          {/* Left Floating Stack: Overview + PO/PR Sparkline Cards */}
          <div className="space-y-4">
            {/* Overview Smoked-Graphite Card */}
            <div className="pf-card-graphite p-5">
              <div className="text-base font-medium text-ink-dark">Overview</div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                {overviewItems.map((item) => (
                  <div key={item.label} className="min-w-0">
                    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="pf-num text-lg font-normal tracking-[-0.03em] text-ink-dark sm:text-xl">
                        {item.value}
                      </span>
                      <span
                        className="pf-num text-xs font-medium"
                        style={{
                          color:
                            item.tone === 'coral'
                              ? 'var(--danger-on-dark)'
                              : item.tone === 'amber'
                                ? 'var(--warning-on-dark)'
                                : 'var(--success-on-dark)',
                        }}
                      >
                        {item.delta}
                      </span>
                    </div>
                    <div className="mt-1 text-xs leading-tight text-ink-darkMuted">
                      {item.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Side-by-Side Smoked-Graphite Sparkline Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[poCard, prCard].map((card) => (
                <div key={card.title} className="pf-card-graphite p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink-dark">
                      {card.title}
                    </span>
                    <Link
                      href={card.href}
                      className="pf-circle-obsidian-sm"
                      aria-label={`Open ${card.title}`}
                    >
                      <ArrowUpRightIcon size={14} />
                    </Link>
                  </div>

                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="pf-num text-xl font-normal tracking-[-0.03em] text-ink-dark">
                      {formatCompactCount(card.value)}
                    </span>
                    <span
                      className="pf-num text-xs font-medium"
                      style={{
                        color:
                          card.tone === 'coral'
                            ? 'var(--danger-on-dark)'
                            : 'var(--success-on-dark)',
                      }}
                    >
                      {card.delta}
                    </span>
                  </div>

                  <MiniSparkline points={card.spark} tone={card.tone} />
                </div>
              ))}
            </div>
          </div>

          {/* Center Open Canvas Spacer (Reveals Regional Map & Callouts on XL Desktop) */}
          <div className="hidden min-h-[260px] lg:block" aria-hidden="true" />

          {/* Right Floating Card: Key Suppliers Proportional Columns */}
          <div className="pf-card-graphite p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-base font-medium text-ink-dark">
                  {isEmployee ? 'Request Status' : 'Key Suppliers'}
                </div>
                <div className="pf-num mt-0.5 text-xs text-ink-darkMuted">
                  <span
                    className="font-semibold"
                    style={{ color: 'var(--success-on-dark)' }}
                  >
                    {isEmployee
                      ? d.metrics.visibleRequests ?? 0
                      : d.metrics.vendorCount ?? keySuppliers.length}
                  </span>{' '}
                  {isEmployee ? 'Total Requests' : 'Total Suppliers'}
                </div>
              </div>

              <Link
                href={isEmployee ? '/requests' : '/vendors'}
                className="pf-circle-obsidian-sm"
                aria-label={isEmployee ? 'View requests' : 'View suppliers'}
              >
                <ArrowUpRightIcon size={14} />
              </Link>
            </div>

            {keySuppliers.length > 0 && !isEmployee ? (
              <div className="mt-5 grid h-[138px] grid-cols-4 items-end gap-2">
                {keySuppliers.slice(0, 4).map((sup) => {
                  const barPct = Math.max(28, Math.min(100, sup.sharePct * 1.8));
                  const isAccent = Boolean(sup.highlight);
                  return (
                    <div
                      key={sup.label}
                      className="flex h-full min-w-0 flex-col justify-end"
                    >
                      <div className="pf-num mb-1.5 text-lg font-normal leading-none text-ink-dark">
                        {sup.sharePct}%
                      </div>
                      <div
                        className="relative flex w-full flex-col justify-end overflow-hidden rounded-sm px-1.5 pb-2"
                        style={{
                          height: `${barPct}%`,
                          background: isAccent
                            ? 'linear-gradient(180deg, oklch(0.618 0.195 14 / 0.24) 0%, oklch(0.618 0.195 14 / 0.88) 100%)'
                            : 'linear-gradient(180deg, oklch(0.95 0.004 255 / 0.65) 0%, oklch(0.55 0.006 255 / 0.25) 100%)',
                          borderTop: isAccent
                            ? '2px solid var(--accent)'
                            : '2px solid oklch(0.98 0.002 255 / 0.85)',
                        }}
                      >
                        <span
                          className="truncate text-xs font-medium text-ink-dark"
                          title={sup.label}
                        >
                          {sup.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                <div className="flex items-center justify-between rounded-md bg-obsidian/40 px-3 py-2 text-xs">
                  <span className="text-ink-darkMuted">Approved requests</span>
                  <span
                    className="pf-num font-semibold"
                    style={{ color: 'var(--success-on-dark)' }}
                  >
                    {d.metrics.approvedRequests ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-obsidian/40 px-3 py-2 text-xs">
                  <span className="text-ink-darkMuted">Pending approval</span>
                  <span
                    className="pf-num font-semibold"
                    style={{ color: 'var(--warning-on-dark)' }}
                  >
                    {d.metrics.pendingApprovals ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-obsidian/40 px-3 py-2 text-xs">
                  <span className="text-ink-darkMuted">Active budgets</span>
                  <span className="pf-num font-semibold text-ink-dark">
                    {d.metrics.budgetCount ?? 0}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Lower Analytical Bento: 2-Column Deep Matte Obsidian Panels */}
      <section className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
        {/* Left Deep Obsidian Panel: Spend by Category & Recent Requests */}
        <div className="pf-card-obsidian flex min-w-0 flex-col overflow-hidden p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-md font-medium tracking-[-0.015em] text-ink-dark">
                {effectiveTableTab === 'categories'
                  ? 'Spend by Category'
                  : 'Recent Purchase Requests'}
              </h2>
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
                    aria-selected={effectiveTableTab === 'categories'}
                    className={`pf-dark-seg-btn ${
                      effectiveTableTab === 'categories' ? 'is-active' : ''
                    }`}
                    onClick={() => setTableTab('categories')}
                  >
                    Categories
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
                href={effectiveTableTab === 'categories' ? '/budgets' : '/requests'}
                className="pf-dark-seg-btn"
              >
                View all
              </Link>
            </div>
          </div>

          {effectiveTableTab === 'categories' ? (
            spendCategories.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="pf-dark-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Spend</th>
                      <th>Txns</th>
                      <th>Suppliers</th>
                      <th>Utilization</th>
                      <th className="w-8 text-right">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {spendCategories.map((row: any) => {
                      const pct = Number(row.utilizationPct ?? 0);
                      const dotColor =
                        pct >= 80
                          ? 'var(--danger-on-dark)'
                          : pct >= 55
                            ? 'var(--warning-on-dark)'
                            : 'var(--success-on-dark)';
                      const clampedPos = Math.max(8, Math.min(94, pct));

                      return (
                        <tr key={row.id}>
                          <td className="min-w-[160px]">
                            <div className="font-medium text-ink-dark">
                              {row.category}
                            </div>
                            <div className="text-xs text-ink-darkMuted">
                              {row.department} · FY {row.fiscalYear}
                            </div>
                          </td>
                          <td className="pf-num whitespace-nowrap font-medium">
                            {formatCurrency(row.spendCents)}
                          </td>
                          <td className="pf-num whitespace-nowrap text-ink-darkMuted">
                            {row.transactions}
                          </td>
                          <td className="pf-num whitespace-nowrap">
                            <span>{row.suppliers}</span>{' '}
                            <span
                              className="text-xs"
                              style={{ color: 'var(--success-on-dark)' }}
                            >
                              (FY{String(row.fiscalYear).slice(-2)})
                            </span>
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="flex items-center gap-3">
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
                          <td className="text-right">
                            <Link
                              href="/budgets"
                              aria-label={`Inspect ${row.category}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-darkMuted transition-colors hover:text-ink-dark"
                            >
                              <MoreIcon size={15} />
                            </Link>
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
                {d.role === 'FINANCE'
                  ? 'Invoice & 3-way match control is your primary queue.'
                  : 'No requests are currently visible in this workspace.'}
              </p>
              <Link href={copy.ctaHref} className="pf-btn pf-btn-primary mt-3">
                {copy.ctaLabel}
              </Link>
            </div>
          )}
        </div>

        {/* Right Column: Total Invoice & Variance Chart + Coral Accent Action Strip */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="pf-card-obsidian flex-1 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-md font-medium tracking-[-0.015em] text-ink-dark">
                  Total Invoice, Variance %
                </h2>
                <p className="pf-num mt-0.5 text-xs text-ink-darkMuted">
                  {formatCurrency(analytics.totalInvoiceCents ?? 0)} billed ·{' '}
                  {formatCurrency(analytics.totalPreventedCents ?? 0)} flagged
                </p>
              </div>

              <div className="pf-dark-seg" role="group" aria-label="Chart range">
                {(['All', 'Monthly', 'Yearly'] as const).map((win) => (
                  <button
                    key={win}
                    type="button"
                    className={`pf-dark-seg-btn ${
                      chartWindow === win ? 'is-active' : ''
                    }`}
                    onClick={() => setChartWindow(win)}
                  >
                    {win}
                  </button>
                ))}
              </div>
            </div>

            <InvoiceComboChart series={filteredSeries} />
          </div>

          {/* Signature Crimson-Coral Accent Action Banner */}
          <div className="pf-cta-obsidian flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="max-w-[34ch] text-sm font-medium text-ink-dark">
              {copy.ctaText}
            </p>
            <Link
              href={copy.ctaHref}
              className="pf-btn border-white/15 bg-obsidian text-ink-dark hover:border-white/30"
            >
              {copy.ctaLabel}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
