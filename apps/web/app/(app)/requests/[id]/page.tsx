'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '../../../../lib/auth';
import { api } from '../../../../lib/api';
import { PageHeader } from '../../../../components/page-header';
import { StatusBadge } from '../../../../components/badge';
import { Table, Th, Td } from '../../../../components/table';
import { ErrorNotice } from '../../../../components/notice';
import { AttachmentPanel } from '../../../../components/attachment-panel';
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  XIcon,
} from '../../../../components/icons';
import { formatCurrency, formatDate, formatDateTime } from '../../../../lib/format';

export default function RequestDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['request', params.id],
    queryFn: () => api.request(params.id),
  });
  const [comment, setComment] = useState('');

  const submit = useMutation({
    mutationFn: () => api.submitRequest(params.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['request', params.id] });
      await qc.invalidateQueries({ queryKey: ['requests'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const decide = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') =>
      api.decideRequest(params.id, {
        decision,
        comment: comment || undefined,
      }),
    onSuccess: async () => {
      setComment('');
      await qc.invalidateQueries({ queryKey: ['request', params.id] });
      await qc.invalidateQueries({ queryKey: ['requests'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const cancel = useMutation({
    mutationFn: () => api.cancelRequest(params.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['request', params.id] });
      await qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });

  if (q.isLoading) {
    return (
      <div className="pf-loading-screen">
        <div className="pf-spinner" />
        <span>Loading request…</span>
      </div>
    );
  }

  if (q.error) return <ErrorNotice message={q.error.message} />;

  const r = q.data;
  const value = r.items.reduce(
    (s: number, i: any) =>
      s + Number(i.quantity) * Number(i.estimatedUnitPriceCents),
    0,
  );
  const canSubmit = r.status === 'DRAFT' && r.requesterId === user?.id;
  const canCancel =
    ['DRAFT', 'SUBMITTED', 'PENDING_APPROVAL'].includes(r.status) &&
    r.requesterId === user?.id;
  const canDecide =
    r.status === 'PENDING_APPROVAL' &&
    (user?.role === 'MANAGER' || user?.role === 'ADMIN') &&
    r.requesterId !== user?.id;
  const canOpenSourcing =
    user?.role === 'PROCUREMENT' || user?.role === 'ADMIN';

  return (
    <div className="max-w-[1260px]">
      <PageHeader
        eyebrow={`Purchase requests · ${r.department?.name ?? 'Request'}`}
        title={r.title}
        description={r.justification}
        action={
          <Link href="/requests" className="pf-btn">
            Back to requests
          </Link>
        }
        meta={<StatusBadge value={r.status} />}
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_380px]">
        <div className="min-w-0 space-y-5">
          <section className="pf-panel overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#EFEFEA] px-5 py-4">
              <div>
                <h2 className="pf-card-title">Requested items</h2>
                <p className="pf-card-subtitle">
                  Commercial baseline captured at request creation.
                </p>
              </div>
              <div className="text-right">
                <div className="pf-label">Estimated total</div>
                <div className="pf-num mt-1 text-[20px] font-semibold text-[#111315]">
                  {formatCurrency(value)}
                </div>
              </div>
            </div>
            <Table className="rounded-none border-0">
              <thead>
                <tr>
                  <Th>Description</Th>
                  <Th className="text-right">Qty</Th>
                  <Th>Unit</Th>
                  <Th className="text-right">Unit price</Th>
                  <Th className="text-right">Total</Th>
                </tr>
              </thead>
              <tbody>
                {r.items.map((i: any) => (
                  <tr key={i.id}>
                    <Td>
                      <div className="font-semibold text-[#111315]">
                        {i.description}
                      </div>
                      {i.notes ? (
                        <div className="mt-0.5 text-[11px] text-[#6E737A]">
                          {i.notes}
                        </div>
                      ) : null}
                    </Td>
                    <Td className="pf-num text-right">{Number(i.quantity)}</Td>
                    <Td>{i.unit}</Td>
                    <Td className="pf-num whitespace-nowrap text-right">
                      {formatCurrency(i.estimatedUnitPriceCents)}
                    </Td>
                    <Td className="pf-num whitespace-nowrap text-right font-semibold text-[#111315]">
                      {formatCurrency(
                        Number(i.quantity) * Number(i.estimatedUnitPriceCents),
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>

          <section className="pf-panel p-5">
            <h2 className="pf-card-title">Approval history</h2>
            <p className="pf-card-subtitle">
              Immutable decision events attached to this request.
            </p>
            <div className="mt-4">
              {r.approvals?.length ? (
                r.approvals.map((a: any) => (
                  <div key={a.id} className="pf-timeline-item">
                    <span className="pf-timeline-icon">
                      {a.decision === 'APPROVED' ? (
                        <CheckIcon size={13} className="text-[#086646]" />
                      ) : (
                        <XIcon size={13} className="text-[#B42318]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#111315]">
                        {a.approver?.name ?? 'Approver'}{' '}
                        <span className="font-normal text-[#6E737A]">
                          · {a.decision}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#4A4F55]">
                        {a.comment || 'No comment provided.'}
                      </div>
                      <div className="pf-num mt-0.5 text-[11px] text-[#6E737A]">
                        {formatDateTime(a.decidedAt)}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="pf-timeline-item">
                  <span className="pf-timeline-icon">
                    <ClockIcon size={13} />
                  </span>
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#111315]">
                      Awaiting decision
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#6E737A]">
                      No approval action has been recorded yet.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {r.rfqs?.length ? (
            <section className="pf-panel p-5">
              <h2 className="pf-card-title">Sourcing linkage</h2>
              <p className="pf-card-subtitle">
                Approved requests converted into supplier RFQs.
              </p>
              <div className="mt-4 space-y-2">
                {r.rfqs.map((rfq: any) => {
                  const content = (
                    <>
                      <div className="min-w-0 flex-1">
                        <strong className="pf-mono block text-[12.5px] text-[#111315]">
                          {rfq.number}
                        </strong>
                        <small className="mt-0.5 block text-[11.5px] text-[#6E737A]">
                          {rfq.title}
                        </small>
                      </div>
                      <StatusBadge value={rfq.status} />
                      {canOpenSourcing ? (
                        <ArrowUpRightIcon
                          size={13}
                          className="shrink-0 text-[#6E737A]"
                        />
                      ) : null}
                    </>
                  );
                  return canOpenSourcing ? (
                    <Link
                      key={rfq.id}
                      href="/rfqs"
                      className="flex items-center gap-3 rounded-[8px] border border-[#E4E4E0] bg-[#FAF9F7] px-3.5 py-3 hover:border-[#CFCFC9]"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div
                      key={rfq.id}
                      className="flex items-center gap-3 rounded-[8px] border border-[#E4E4E0] bg-[#FAF9F7] px-3.5 py-3"
                    >
                      {content}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-5">
          <section className="pf-panel p-5">
            <h2 className="pf-card-title">Request details</h2>
            <div className="mt-4 space-y-3.5 text-[12.5px]">
              <div>
                <div className="pf-label">Requester</div>
                <div className="mt-1 font-semibold text-[#111315]">
                  {r.requester?.name}
                </div>
                <div className="text-[11.5px] text-[#6E737A]">
                  {r.requester?.email}
                </div>
              </div>
              <div>
                <div className="pf-label">Department</div>
                <div className="mt-1 font-semibold text-[#111315]">
                  {r.department?.name}
                </div>
              </div>
              <div>
                <div className="pf-label">Budget</div>
                <div className="mt-1 font-semibold text-[#111315]">
                  {r.budget?.name ?? 'Not assigned'}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-[#EFEFEA] pt-3">
                <div>
                  <div className="pf-label">Needed by</div>
                  <div className="pf-num mt-1 font-semibold text-[#111315]">
                    {formatDate(r.neededBy)}
                  </div>
                </div>
                <div>
                  <div className="pf-label">Created</div>
                  <div className="pf-num mt-1 font-semibold text-[#111315]">
                    {formatDate(r.createdAt)}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {canDecide ? (
            <section className="pf-panel p-5">
              <h2 className="pf-card-title">Manager decision</h2>
              <p className="pf-card-subtitle">
                Rejecting requires a documented reason.
              </p>
              <textarea
                className="pf-input mt-3 min-h-[96px] resize-y"
                placeholder="Decision comment…"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="pf-btn pf-btn-danger"
                  disabled={decide.isPending || !comment.trim()}
                  onClick={() => decide.mutate('REJECTED')}
                >
                  <XIcon size={13} />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  className="pf-btn pf-btn-primary"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate('APPROVED')}
                >
                  <CheckIcon size={13} />
                  <span>Approve</span>
                </button>
              </div>
            </section>
          ) : null}

          <section className="pf-panel p-5">
            <h2 className="pf-card-title">Actions</h2>
            <div className="mt-3 space-y-2">
              {canSubmit ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary w-full"
                  disabled={submit.isPending}
                  onClick={() => submit.mutate()}
                >
                  <span>
                    {submit.isPending
                      ? 'Submitting…'
                      : 'Submit for approval'}
                  </span>
                  <ArrowUpRightIcon size={13} />
                </button>
              ) : null}
              {canCancel ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-danger w-full"
                  disabled={cancel.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Cancel this purchase request? This action cannot be undone after the workflow advances.',
                      )
                    ) {
                      cancel.mutate();
                    }
                  }}
                >
                  <XIcon size={13} />
                  <span>
                    {cancel.isPending ? 'Cancelling…' : 'Cancel request'}
                  </span>
                </button>
              ) : null}
              {!canSubmit && !canCancel && !canDecide ? (
                <p className="text-[12px] text-[#6E737A]">
                  No action is available at this workflow stage.
                </p>
              ) : null}
            </div>
            {submit.error || decide.error || cancel.error ? (
              <div className="mt-3">
                <ErrorNotice
                  message={(submit.error || decide.error || cancel.error)!.message}
                />
              </div>
            ) : null}
          </section>

          <AttachmentPanel
            entityType="PurchaseRequest"
            entityId={r.id}
            canUpload={
              user?.role === 'EMPLOYEE' ||
              user?.role === 'MANAGER' ||
              user?.role === 'PROCUREMENT' ||
              user?.role === 'ADMIN'
            }
          />
        </aside>
      </div>
    </div>
  );
}
