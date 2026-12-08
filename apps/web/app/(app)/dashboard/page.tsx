'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { STARTER_WORKSPACE_KEY } from '../../../lib/auth';
import { api, type StarterAccount } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { ErrorNotice, EmptyNotice } from '../../../components/notice';
import { ArrowUpRightIcon, XIcon } from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

const roleCopy: Record<
  string,
  {
    eyebrow: string;
    title: string;
    description: string;
    primary: [string, string];
  }
> = {
  EMPLOYEE: {
    eyebrow: 'Workspace · Requester',
    title: 'My procurement requests',
    description:
      'Track your submitted requests, manager approval status, and downstream sourcing progress.',
    primary: ['/requests/new', 'Create purchase request'],
  },
  MANAGER: {
    eyebrow: 'Workspace · Manager',
    title: 'Approval workspace',
    description:
      'Review direct-report purchase requests and approve eligible purchase orders.',
    primary: ['/requests', 'Review approvals'],
  },
  PROCUREMENT: {
    eyebrow: 'Workspace · Procurement',
    title: 'Sourcing workspace',
    description:
      'Advance approved demand through supplier RFQs, quote selection, purchase orders, and receiving.',
    primary: ['/rfqs', 'Open sourcing'],
  },
  FINANCE: {
    eyebrow: 'Workspace · Finance',
    title: 'Finance workspace',
    description:
      'Govern departmental spend allocations, 3-way invoice matching, and pre-disbursement anomaly resolution.',
    primary: ['/three-way-match', 'Open 3-Way Match Audit'],
  },
  ADMIN: {
    eyebrow: 'Workspace · Administration',
    title: 'Executive overview',
    description:
      'Real-time visibility across spend commitments, 3-way match exceptions, and sourcing throughput.',
    primary: ['/three-way-match', 'Open 3-Way Match Audit'],
  },
};

type StarterGuide = {
  organizationName: string;
  organizationSlug: string;
  starterAccounts: StarterAccount[];
};

export default function DashboardPage() {
  const [starterGuide, setStarterGuide] = useState<StarterGuide | null>(null);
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

  if (q.isLoading) {
    return (
      <div className="max-w-[1380px] space-y-5">
        <div className="pf-skeleton h-12 w-72 rounded-[8px]" />
        <div className="pf-metric-strip pf-metric-strip-4">
          <div className="pf-metric-cell"><div className="pf-skeleton h-14 rounded" /></div>
          <div className="pf-metric-cell"><div className="pf-skeleton h-14 rounded" /></div>
          <div className="pf-metric-cell"><div className="pf-skeleton h-14 rounded" /></div>
          <div className="pf-metric-cell"><div className="pf-skeleton h-14 rounded" /></div>
        </div>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="pf-panel p-5"><div className="pf-skeleton h-52 rounded" /></div>
          <div className="pf-panel p-5"><div className="pf-skeleton h-52 rounded" /></div>
        </div>
      </div>
    );
  }

  if (q.error) {
    return <ErrorNotice message={q.error.message} />;
  }

  const d = q.data;
  const copy = roleCopy[d.role] ?? roleCopy.EMPLOYEE;
  const budgets: any[] = d.budgets ?? [];

  const kpis: Array<{
    label: string;
    value: string | number;
    note: string;
    tone?: 'danger' | 'success';
  }> =
    d.role === 'EMPLOYEE'
      ? [
          {
            label: 'My requests',
            value: d.metrics.visibleRequests,
            note: 'Visible in your scope',
          },
          {
            label: 'Awaiting approval',
            value: d.metrics.pendingApprovals,
            note: 'Pending manager decision',
          },
          {
            label: 'Approved',
            value: d.metrics.approvedRequests,
            note: 'Ready for sourcing',
            tone: 'success',
          },
        ]
      : d.role === 'MANAGER'
        ? [
            {
              label: 'Pending approvals',
              value: d.metrics.pendingApprovals,
              note: 'Direct-report decisions',
            },
            {
              label: 'Team requests',
              value: d.metrics.visibleRequests,
              note: 'In your approval scope',
            },
            {
              label: 'POs to approve',
              value: d.metrics.pendingPurchaseOrders,
              note: 'Eligible purchase orders',
            },
          ]
        : d.role === 'PROCUREMENT'
          ? [
              {
                label: 'Open RFQs',
                value: d.metrics.openRfqs,
                note: 'Active sourcing events',
              },
              {
                label: 'Quotes to review',
                value: d.metrics.quotesAwaitingAction,
                note: 'Commercial comparison',
              },
              {
                label: 'Receipts due',
                value: d.metrics.receiptsDue,
                note: 'Issued POs with open qty',
              },
              {
                label: 'Active POs',
                value: d.metrics.activePurchaseOrders,
                note: 'Orders in motion',
              },
            ]
          : d.role === 'FINANCE'
            ? [
                {
                  label: 'Invoices needing attention',
                  value: d.metrics.invoicesNeedingAttention,
                  note: 'Verification & exception queue',
                  tone: d.metrics.invoicesNeedingAttention > 0 ? 'danger' : undefined,
                },
                {
                  label: 'POs in motion',
                  value: d.metrics.activePurchaseOrders,
                  note: 'Committed spend context',
                },
                {
                  label: 'Active budgets',
                  value: d.metrics.budgetCount,
                  note: 'Configured spend controls',
                },
              ]
            : [
                {
                  label: 'Workspace users',
                  value: d.metrics.userCount,
                  note: 'Provisioned identities',
                },
                {
                  label: 'Open RFQs',
                  value: d.metrics.openRfqs,
                  note: 'Sourcing events in flight',
                },
                {
                  label: 'Invoices attention',
                  value: d.metrics.invoicesNeedingAttention,
                  note: 'Exceptions & pending review',
                  tone: d.metrics.invoicesNeedingAttention > 0 ? 'danger' : undefined,
                },
                {
                  label: 'Active budgets',
                  value: d.metrics.budgetCount,
                  note: 'Configured spend controls',
                },
              ];

  const stripColsClass =
    kpis.length === 4 ? 'pf-metric-strip-4' : 'pf-metric-strip-3';

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Link href={copy.primary[0]} className="pf-btn pf-btn-primary">
            <span>{copy.primary[1]}</span>
            <ArrowUpRightIcon size={14} />
          </Link>
        }
      />

      {/* Unified Architectural KPI Ledger Strip */}
      <section className={`pf-metric-strip ${stripColsClass} mb-5`}>
        {kpis.map((item) => (
          <div className="pf-metric-cell" key={item.label}>
            <div className="pf-metric-label">{item.label}</div>
            <div
              className={`pf-metric-value ${
                item.tone === 'danger'
                  ? 'text-[#B42318]'
                  : item.tone === 'success'
                    ? 'text-[#086646]'
                    : ''
              }`}
            >
              {item.value}
            </div>
            <div className="pf-metric-note">{item.note}</div>
          </div>
        ))}
      </section>

      {starterGuide ? (
        <section className="pf-panel mb-5 border-[#D3E8DF] bg-[#F5FBF8] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#086646]">
                Starter workspace provisioned
              </div>
              <div className="mt-1 text-[15px] font-semibold text-[#111315]">
                {starterGuide.organizationName}{' '}
                <span className="pf-mono text-[12px] font-normal text-[#4A4F55]">
                  ({starterGuide.organizationSlug})
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-[#4A4F55]">
                Sample role accounts share your setup password. Sign out and sign
                in with any account below to test role boundaries.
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
                className="rounded-[8px] border border-[#D3E8DF] bg-white px-3.5 py-2.5"
              >
                <div className="pf-mono text-[10px] font-semibold text-[#086646]">
                  {acc.role}
                </div>
                <div className="mt-0.5 text-[12.5px] font-semibold text-[#111315]">
                  {acc.name}
                </div>
                <div className="pf-mono mt-0.5 break-all text-[11px] text-[#4A4F55]">
                  {acc.email}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Two-Column Operational Ledger */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Left: Recent Purchase Requests */}
        <section className="pf-panel min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[#EFEFEA] px-5 py-4">
            <div>
              <h2 className="pf-card-title">Recent purchase requests</h2>
              <p className="pf-card-subtitle">
                Requests visible within your active role scope.
              </p>
            </div>

            {d.role !== 'FINANCE' ? (
              <Link
                className="pf-link inline-flex items-center gap-1 whitespace-nowrap"
                href="/requests"
              >
                <span>Open register</span>
                <ArrowUpRightIcon size={13} />
              </Link>
            ) : (
              <Link
                className="pf-link inline-flex items-center gap-1 whitespace-nowrap"
                href="/invoices"
              >
                <span>Open invoices</span>
                <ArrowUpRightIcon size={13} />
              </Link>
            )}
          </div>

          {d.recentRequests?.length ? (
            <Table className="rounded-none border-0">
              <thead>
                <tr>
                  <Th>Request</Th>
                  <Th>Owner</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Created</Th>
                </tr>
              </thead>

              <tbody>
                {d.recentRequests.map((r: any) => (
                  <tr key={r.id}>
                    <td>
                      <Link
                        href={`/requests/${r.id}`}
                        className="font-semibold text-[#111315] hover:text-[#086646]"
                      >
                        {r.title}
                      </Link>
                      <div className="mt-0.5 text-[11.5px] text-[#6E737A]">
                        {r.department.name}
                      </div>
                    </td>

                    <Td className="whitespace-nowrap">{r.requester.name}</Td>

                    <Td>
                      <StatusBadge value={r.status} />
                    </Td>

                    <Td className="pf-num whitespace-nowrap text-right text-[#6E737A]">
                      {formatDate(r.createdAt)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="p-5">
              <EmptyNotice>
                {d.role === 'FINANCE'
                  ? 'Invoice & 3-way match control is your primary queue. Open 3-Way Match Audit to review exceptions.'
                  : 'No requests are currently visible in this workspace.'}
              </EmptyNotice>
            </div>
          )}
        </section>

        {/* Right: Budget & Spend Control Portfolio */}
        <section className="pf-panel min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[#EFEFEA] px-5 py-4">
            <div>
              <h2 className="pf-card-title">Spend control &amp; budgets</h2>
              <p className="pf-card-subtitle">
                Row-locked PO commitments and verified invoice spend.
              </p>
            </div>
            <Link
              href="/budgets"
              className="pf-link inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>All budgets</span>
              <ArrowUpRightIcon size={13} />
            </Link>
          </div>

          {!budgets.length ? (
            <div className="p-5">
              <EmptyNotice>No budgets configured yet.</EmptyNotice>
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFEA]">
              {budgets.slice(0, 4).map((b: any) => {
                const allocated = Number(b.allocatedCents ?? 0);
                const committed = Number(b.committedCents ?? 0);
                const verified = Number(b.verifiedCents ?? 0);
                const available = Math.max(0, allocated - committed - verified);
                const verifiedPct = allocated
                  ? Math.min(100, (verified / allocated) * 100)
                  : 0;
                const committedPct = allocated
                  ? Math.min(100 - verifiedPct, (committed / allocated) * 100)
                  : 0;
                const totalPct = allocated
                  ? Math.min(100, Math.round(((committed + verified) / allocated) * 100))
                  : 0;

                return (
                  <div key={b.id} className="p-4 sm:px-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#111315]">
                          {b.name}
                        </div>
                        <div className="pf-num mt-0.5 text-[11.5px] text-[#6E737A]">
                          FY {b.fiscalYear}
                          {b.department?.name ? ` · ${b.department.name}` : ''}
                        </div>
                      </div>
                      <span className="pf-num shrink-0 rounded-[5px] border border-[#E4E4E0] bg-[#FAF9F7] px-2 py-0.5 text-[11.5px] font-semibold text-[#111315]">
                        {totalPct}%
                      </span>
                    </div>

                    {/* Dual-Segment Spend Bar: Verified (Veridian) + Committed (Slate/Amber) */}
                    <div
                      className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[#EFEFEA]"
                      aria-label={`Budget utilization ${totalPct}%`}
                    >
                      <span
                        className="h-full bg-[#086646]"
                        style={{ width: `${verifiedPct}%` }}
                      />
                      <span
                        className="h-full bg-[#D97706]"
                        style={{ width: `${committedPct}%` }}
                      />
                    </div>

                    <div className="pf-num mt-2.5 grid grid-cols-3 gap-2 text-[11.5px]">
                      <div>
                        <span className="inline-flex items-center gap-1 text-[#6E737A]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#086646]" />
                          Verified
                        </span>
                        <div className="mt-0.5 font-medium text-[#111315]">
                          {formatCurrency(verified)}
                        </div>
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 text-[#6E737A]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                          Committed
                        </span>
                        <div className="mt-0.5 font-medium text-[#111315]">
                          {formatCurrency(committed)}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[#6E737A]">Available</span>
                        <div className="mt-0.5 font-semibold text-[#111315]">
                          {formatCurrency(available)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
