'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import {
  CheckIcon,
  ChevronRightIcon,
  FileTextIcon,
  SearchIcon,
  XIcon,
} from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

export default function RequestsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['requests'], queryFn: () => api.requests() });
  const requests = useMemo(() => q.data ?? [], [q.data]);
  const pending = requests.filter((r: any) => r.status === 'PENDING_APPROVAL');
  const approved = requests.filter((r: any) => r.status === 'APPROVED').length;
  const isManager = user?.role === 'MANAGER';
  const canCreate = user?.role === 'EMPLOYEE';
  const isProcurement = user?.role === 'PROCUREMENT';

  const [rejectId, setRejectId] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!rejectId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRejectId('');
        setRejectReason('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rejectId]);

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term.length || statusFilter !== 'ALL'
      ? term
        ? requests.filter(
            (r: any) =>
              (statusFilter === 'ALL' || r.status === statusFilter) &&
              (r.title.toLowerCase().includes(term) ||
                r.requester.name.toLowerCase().includes(term) ||
                r.department.name.toLowerCase().includes(term)),
          )
        : requests.filter((r: any) => r.status === statusFilter)
      : requests;
  }, [requests, statusFilter, search]);

  const decide = useMutation({
    mutationFn: ({
      id,
      decision,
      comment,
    }: {
      id: string;
      decision: 'APPROVED' | 'REJECTED';
      comment?: string;
    }) => api.decideRequest(id, { decision, comment }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['requests'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
        qc.invalidateQueries({ queryKey: ['request'] }),
      ]);
    },
  });

  const title = isManager
    ? 'Approval queue'
    : isProcurement
      ? 'Approved demand'
      : 'Purchase requests';
  const description = isManager
    ? 'Review purchase requests submitted by your direct reports.'
    : isProcurement
      ? 'Approved internal demand ready to enter competitive sourcing.'
      : 'Create and track purchase requests from draft through manager approval and sourcing.';

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow={
          isManager
            ? 'Manager · Approvals'
            : isProcurement
              ? 'Procurement · Demand Intake'
              : 'Workspace · Demand'
        }
        title={title}
        description={description}
        action={
          <div className="flex flex-wrap gap-2">
            {canCreate ? (
              <Link href="/requests/new" className="pf-btn pf-btn-primary">
                <FileTextIcon size={14} />
                <span>New request</span>
              </Link>
            ) : null}
            {isProcurement ? (
              <Link href="/rfqs" className="pf-btn pf-btn-primary">
                <span>Open sourcing</span>
                <ChevronRightIcon size={14} />
              </Link>
            ) : null}
          </div>
        }
      />

      {isManager ? (
        <section className="pf-panel mb-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
            <div>
              <h2 className="pf-card-title">Requests awaiting your decision</h2>
              <p className="pf-card-subtitle">
                Direct-report requests pending manager approval.
              </p>
            </div>
            <span className="pf-badge pf-badge-warning">
              <span className="pf-badge-dot" aria-hidden="true" />
              {pending.length} pending
            </span>
          </div>
          {!pending.length ? (
            <div className="p-5">
              <EmptyNotice>
                No direct-report requests are waiting for approval.
              </EmptyNotice>
            </div>
          ) : (
            <div className="divide-y divide-line-subtle">
              {pending.map((r: any) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/requests/${r.id}`}
                      className="text-base font-semibold text-ink hover:text-accent"
                    >
                      {r.title}
                    </Link>
                    <div className="pf-num mt-0.5 text-xs text-ink-tertiary">
                      {r.requester.name} · {r.department.name} ·{' '}
                      <strong className="text-ink">
                        {formatCurrency(
                          r.items.reduce(
                            (s: number, i: any) =>
                              s +
                              Number(i.quantity) *
                                Number(i.estimatedUnitPriceCents),
                            0,
                          ),
                        )}
                      </strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/requests/${r.id}`}
                      className="pf-btn pf-btn-sm"
                    >
                      Review
                    </Link>
                    <button
                      type="button"
                      className="pf-btn pf-btn-primary pf-btn-sm"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({ id: r.id, decision: 'APPROVED' })
                      }
                    >
                      <CheckIcon size={13} />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      className="pf-btn pf-btn-danger pf-btn-sm"
                      disabled={decide.isPending}
                      onClick={() => {
                        setRejectId(r.id);
                        setRejectReason('');
                      }}
                    >
                      <XIcon size={13} />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        {isProcurement ? (
          <>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Approved demand</div>
              <div className="pf-metric-value">{requests.length}</div>
              <div className="pf-metric-note">
                Requests eligible for sourcing
              </div>
            </div>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Linked to RFQ</div>
              <div className="pf-metric-value">
                {requests.filter((r: any) => (r.rfqs?.length ?? 0) > 0).length}
              </div>
              <div className="pf-metric-note">Active sourcing linkage</div>
            </div>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Ready to source</div>
              <div className="pf-metric-value text-success">
                {
                  requests.filter((r: any) => (r.rfqs?.length ?? 0) === 0)
                    .length
                }
              </div>
              <div className="pf-metric-note">
                Approved requests without an RFQ
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Visible requests</div>
              <div className="pf-metric-value">{requests.length}</div>
              <div className="pf-metric-note">Within current role scope</div>
            </div>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Pending approval</div>
              <div className="pf-metric-value">{pending.length}</div>
              <div className="pf-metric-note">Awaiting manager decision</div>
            </div>
            <div className="pf-metric-cell">
              <div className="pf-metric-label">Approved</div>
              <div className="pf-metric-value text-success">{approved}</div>
              <div className="pf-metric-note">Eligible for sourcing</div>
            </div>
          </>
        )}
      </section>

      <section className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">Request register</h2>
            <p className="pf-card-subtitle">Sorted by most recently created.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="pf-select-inline"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter requests by status"
            >
              <option value="ALL">All statuses ({requests.length})</option>
              <option value="PENDING_APPROVAL">Pending approval</option>
              <option value="APPROVED">Approved</option>
              <option value="DRAFT">Draft</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <label className="relative w-full sm:w-[220px]">
              <SearchIcon
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-tertiary"
              />
              <input
                className="pf-input pl-8 text-sm"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, requester…"
                aria-label="Search purchase requests"
              />
            </label>
          </div>
        </div>

        {q.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-10" />
            <div className="pf-skeleton h-10" />
          </div>
        ) : q.error ? (
          <div className="p-4">
            <ErrorNotice message={q.error.message} />
          </div>
        ) : !filteredRequests.length ? (
          <div className="p-5">
            <EmptyNotice>
              {requests.length
                ? 'No purchase requests match the current filter.'
                : isProcurement
                  ? 'No approved requests are ready for sourcing.'
                  : 'No purchase requests yet.'}
            </EmptyNotice>
          </div>
        ) : (
          <Table flat>
            <thead>
              <tr>
                <Th>Request</Th>
                <Th>Requester</Th>
                <Th>Department</Th>
                <Th className="text-right">Estimated value</Th>
                <Th>Status</Th>
                <Th>Created</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((r: any) => {
                const value = r.items.reduce(
                  (s: number, i: any) =>
                    s + Number(i.quantity) * Number(i.estimatedUnitPriceCents),
                  0,
                );
                const actionable =
                  isManager &&
                  r.status === 'PENDING_APPROVAL' &&
                  r.requesterId !== user?.id;
                return (
                  <tr key={r.id}>
                    <Td>
                      <Link
                        className="font-semibold text-ink hover:text-accent"
                        href={`/requests/${r.id}`}
                      >
                        {r.title}
                      </Link>
                      <div className="pf-mono mt-0.5 text-xs text-ink-tertiary">
                        REQ-{String(r.id).slice(-6).toUpperCase()}
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">{r.requester.name}</Td>
                    <Td className="whitespace-nowrap">{r.department.name}</Td>
                    <Td className="pf-num whitespace-nowrap text-right font-semibold text-ink">
                      {formatCurrency(value)}
                    </Td>
                    <Td>
                      <StatusBadge value={r.status} />
                    </Td>
                    <Td className="pf-num whitespace-nowrap text-ink-tertiary">
                      {formatDate(r.createdAt)}
                    </Td>
                    <Td className="text-right">
                      <Link
                        href={`/requests/${r.id}`}
                        className="pf-link inline-flex items-center gap-0.5"
                        aria-label={
                          actionable ? 'Review request' : 'Open request'
                        }
                      >
                        <span>{actionable ? 'Review' : 'Open'}</span>
                        <ChevronRightIcon size={14} />
                      </Link>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>

      {decide.error ? (
        <div className="mt-4">
          <ErrorNotice message={decide.error.message} />
        </div>
      ) : null}

      {rejectId ? (
        <div
          className="pf-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-request-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setRejectId('');
              setRejectReason('');
            }
          }}
        >
          <div className="pf-modal-panel w-full max-w-[480px] p-6">
            <h3
              id="reject-request-title"
              className="text-md font-semibold text-ink"
            >
              Reject purchase request
            </h3>
            <p className="mt-1.5 text-sm text-ink-secondary">
              A rejection reason is required and retained in the approval
              history and audit trail.
            </p>
            <label className="pf-field mt-4">
              <span>Rejection reason</span>
              <textarea
                className="pf-input min-h-[110px] resize-y"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain the reason for rejection…"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="pf-btn"
                onClick={() => {
                  setRejectId('');
                  setRejectReason('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="pf-btn pf-btn-danger"
                disabled={!rejectReason.trim() || decide.isPending}
                onClick={() =>
                  decide.mutate(
                    {
                      id: rejectId,
                      decision: 'REJECTED',
                      comment: rejectReason.trim(),
                    },
                    {
                      onSuccess: () => {
                        setRejectId('');
                        setRejectReason('');
                      },
                    },
                  )
                }
              >
                {decide.isPending ? 'Rejecting…' : 'Reject request'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
