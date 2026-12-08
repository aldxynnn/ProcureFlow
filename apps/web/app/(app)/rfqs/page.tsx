'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import {
  ArrowUpRightIcon,
  BuildingIcon,
  CheckIcon,
  PlusIcon,
  RepeatIcon,
} from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

export default function RfqsPage() {
  const qc = useQueryClient();
  const rfqs = useQuery({ queryKey: ['rfqs'], queryFn: api.rfqs });
  const requests = useQuery({
    queryKey: ['requests', 'approved'],
    queryFn: () => api.requests('APPROVED'),
  });
  const vendors = useQuery({
    queryKey: ['vendors'],
    queryFn: () => api.vendors(),
  });

  const [requestId, setRequestId] = useState('');
  const [inviteRfqId, setInviteRfqId] = useState('');
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [rfqId, setRfqId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [quoteItems, setQuoteItems] = useState<any[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [leadTime, setLeadTime] = useState('7');
  const [payment, setPayment] = useState('Net 30');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');

  const rows = useMemo(() => rfqs.data ?? [], [rfqs.data]);
  const eligibleRequests = useMemo(
    () =>
      (requests.data ?? []).filter(
        (r: any) =>
          !(r.rfqs ?? []).some((rfq: any) => rfq.status !== 'CANCELLED'),
      ),
    [requests.data],
  );

  const createRfq = useMutation({
    mutationFn: () => api.createRfq({ purchaseRequestId: requestId }),
    onSuccess: async (d) => {
      setRequestId('');
      setInviteRfqId(d.id);
      await qc.invalidateQueries({ queryKey: ['rfqs'] });
      await qc.invalidateQueries({ queryKey: ['requests', 'approved'] });
    },
  });

  const invite = useMutation({
    mutationFn: () => api.inviteVendors(inviteRfqId, selectedVendorIds),
    onSuccess: async () => {
      setSelectedVendorIds([]);
      await qc.invalidateQueries({ queryKey: ['rfqs'] });
    },
  });

  const openRfq = rows.find((r: any) => r.id === rfqId);
  const invited =
    openRfq?.invitations?.filter((i: any) => i.status === 'INVITED') ?? [];

  const createQuote = useMutation({
    mutationFn: () =>
      api.createQuote(rfqId, {
        vendorId,
        referenceNumber: referenceNumber.trim() || undefined,
        leadTimeDays: Number(leadTime),
        paymentTerms: payment.trim() || undefined,
        validUntil: validUntil || undefined,
        items: quoteItems.map((i) => ({
          rfqItemId: i.id,
          quantity: Number(i.quantity),
          unitPrice: Number(prices[i.id] ?? 0),
        })),
      }),
    onSuccess: async () => {
      setVendorId('');
      setRfqId('');
      setQuoteItems([]);
      setPrices({});
      setReferenceNumber('');
      setValidUntil('');
      await qc.invalidateQueries({ queryKey: ['rfqs'] });
    },
  });

  const select = useMutation({
    mutationFn: ({ rfqId, quoteId }: { rfqId: string; quoteId: string }) =>
      api.selectQuote(rfqId, quoteId, {
        rationale:
          'Commercial comparison completed in procurement workspace.',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rfqs'] }),
  });

  const toggleVendor = (id: string) =>
    setSelectedVendorIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );

  const openOptions = useMemo(
    () => rows.filter((r: any) => r.status === 'OPEN'),
    [rows],
  );

  if (rfqs.isLoading) {
    return (
      <div className="pf-loading-screen">
        <div className="pf-spinner" />
        <span>Loading sourcing workspace…</span>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow="Source & Buy · Sourcing"
        title="RFQs & quote comparison"
        description="Convert approved requests into competitive supplier RFQs, capture normalized quotations, and award winning commercial bids."
      />

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Open RFQs</div>
          <div className="pf-metric-value">{openOptions.length}</div>
          <div className="pf-metric-note">Active sourcing events</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Quotes received</div>
          <div className="pf-metric-value">
            {rows.reduce((s: number, r: any) => s + r.quotes.length, 0)}
          </div>
          <div className="pf-metric-note">Across current RFQs</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Awards</div>
          <div className="pf-metric-value text-[#086646]">
            {rows.reduce(
              (s: number, r: any) =>
                s + r.quotes.filter((q: any) => q.status === 'SELECTED').length,
              0,
            )}
          </div>
          <div className="pf-metric-note">Selected supplier bids</div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="pf-panel p-5">
          <div className="flex items-start justify-between gap-2 border-b border-[#EFEFEA] pb-3.5">
            <div>
              <h2 className="pf-card-title">1. Create RFQ</h2>
              <p className="pf-card-subtitle">
                Eligible approved requests without an active RFQ.
              </p>
            </div>
            <span className="pf-step-dot">
              <PlusIcon size={13} />
            </span>
          </div>

          <select
            className="pf-input mt-4"
            value={requestId}
            onChange={(e) => setRequestId(e.target.value)}
            aria-label="Select approved purchase request"
          >
            <option value="">Approved request…</option>
            {eligibleRequests.map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!requestId || createRfq.isPending}
            className="pf-btn pf-btn-primary mt-3 w-full"
            onClick={() => createRfq.mutate()}
          >
            <span>{createRfq.isPending ? 'Creating…' : 'Create RFQ'}</span>
            <ArrowUpRightIcon size={13} />
          </button>

          {createRfq.error ? (
            <div className="mt-3">
              <ErrorNotice message={createRfq.error.message} />
            </div>
          ) : null}
        </section>

        <section className="pf-panel p-5">
          <div className="flex items-start justify-between gap-2 border-b border-[#EFEFEA] pb-3.5">
            <div>
              <h2 className="pf-card-title">2. Invite suppliers</h2>
              <p className="pf-card-subtitle">
                Suppliers must be invited before quoting.
              </p>
            </div>
            <span className="pf-step-dot">
              <BuildingIcon size={13} />
            </span>
          </div>

          <select
            className="pf-input mt-4"
            value={inviteRfqId}
            onChange={(e) => {
              setInviteRfqId(e.target.value);
              setSelectedVendorIds([]);
            }}
            aria-label="Select open RFQ to invite suppliers"
          >
            <option value="">Open RFQ…</option>
            {openOptions.map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.number} · {r.title}
              </option>
            ))}
          </select>

          <div className="mt-3 max-h-[168px] space-y-1.5 overflow-auto">
            {!vendors.data?.length ? (
              <EmptyNotice>No active suppliers configured.</EmptyNotice>
            ) : (
              vendors.data.map((v: any) => (
                <label
                  key={v.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-[7px] border border-[#E4E4E0] bg-[#FAF9F7] px-3 py-2 hover:border-[#CFCFC9]"
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-[#141619]"
                    disabled={!inviteRfqId}
                    checked={selectedVendorIds.includes(v.id)}
                    onChange={() => toggleVendor(v.id)}
                  />
                  <span className="text-[12.5px] font-medium text-[#111315]">
                    {v.displayName}
                  </span>
                </label>
              ))
            )}
          </div>

          <button
            type="button"
            disabled={
              !inviteRfqId || !selectedVendorIds.length || invite.isPending
            }
            className="pf-btn pf-btn-primary mt-3 w-full"
            onClick={() => invite.mutate()}
          >
            {invite.isPending ? 'Inviting…' : 'Invite selected suppliers'}
          </button>

          {invite.error ? (
            <div className="mt-3">
              <ErrorNotice message={invite.error.message} />
            </div>
          ) : null}
        </section>

        <section className="pf-panel p-5">
          <div className="flex items-start justify-between gap-2 border-b border-[#EFEFEA] pb-3.5">
            <div>
              <h2 className="pf-card-title">3. Record quote</h2>
              <p className="pf-card-subtitle">
                Capture pricing, lead time, and commercial terms.
              </p>
            </div>
            <span className="pf-step-dot">
              <RepeatIcon size={13} />
            </span>
          </div>

          <select
            className="pf-input mt-4"
            value={rfqId}
            onChange={(e) => {
              setRfqId(e.target.value);
              setVendorId('');
              const r = rows.find((x: any) => x.id === e.target.value);
              setQuoteItems(r?.items ?? []);
              setPrices({});
            }}
            aria-label="Select open RFQ to record quote"
          >
            <option value="">Open RFQ…</option>
            {openOptions.map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.number} · {r.title}
              </option>
            ))}
          </select>

          <select
            className="pf-input mt-2.5"
            value={vendorId}
            onChange={(e) => setVendorId(e.target.value)}
            aria-label="Select invited supplier"
          >
            <option value="">Invited supplier…</option>
            {invited.map((i: any) => (
              <option key={i.vendorId} value={i.vendorId}>
                {i.vendor.displayName}
              </option>
            ))}
          </select>

          {quoteItems.length ? (
            <>
              <div className="mt-3 space-y-2">
                {quoteItems.map((i: any) => (
                  <div
                    key={i.id}
                    className="grid gap-2 md:grid-cols-[1fr_80px_120px]"
                  >
                    <div className="rounded-[7px] border border-[#E4E4E0] bg-[#FAF9F7] px-3 py-2 text-[12px] font-medium text-[#111315]">
                      {i.description}
                      <div className="pf-num text-[11px] text-[#6E737A]">
                        {Number(i.quantity)} {i.unit}
                      </div>
                    </div>
                    <input
                      className="pf-input pf-num"
                      value={Number(i.quantity)}
                      readOnly
                    />
                    <input
                      className="pf-input pf-num"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Unit price"
                      value={prices[i.id] ?? ''}
                      onChange={(e) =>
                        setPrices({ ...prices, [i.id]: e.target.value })
                      }
                    />
                  </div>
                ))}
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input
                  className="pf-input pf-mono"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Quote ref #"
                />
                <input
                  className="pf-input pf-num"
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
                <input
                  className="pf-input pf-num"
                  type="number"
                  min="0"
                  value={leadTime}
                  onChange={(e) => setLeadTime(e.target.value)}
                  placeholder="Lead time (days)"
                />
                <input
                  className="pf-input"
                  value={payment}
                  onChange={(e) => setPayment(e.target.value)}
                  placeholder="Payment terms"
                />
              </div>

              <button
                type="button"
                disabled={
                  !rfqId ||
                  !vendorId ||
                  quoteItems.some(
                    (i: any) => !prices[i.id] || Number(prices[i.id]) < 0,
                  ) ||
                  createQuote.isPending
                }
                className="pf-btn pf-btn-primary mt-3 w-full"
                onClick={() => createQuote.mutate()}
              >
                {createQuote.isPending ? 'Recording…' : 'Record quotation'}
              </button>
            </>
          ) : (
            <div className="mt-4 rounded-[8px] border border-dashed border-[#CFCFC9] bg-[#FAF9F7] p-4 text-[12px] text-[#6E737A]">
              Choose an open RFQ and invited supplier to load its line items.
            </div>
          )}

          {createQuote.error ? (
            <div className="mt-3">
              <ErrorNotice message={createQuote.error.message} />
            </div>
          ) : null}
        </section>
      </div>

      <section className="mt-5 space-y-4">
        {!rows.length ? (
          <EmptyNotice>No sourcing events yet.</EmptyNotice>
        ) : (
          rows.map((r: any) => (
            <div key={r.id} className="pf-panel overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFEFEA] px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="pf-mono text-[12px] font-semibold text-[#6E737A]">
                      {r.number}
                    </span>
                    <StatusBadge value={r.status} />
                  </div>
                  <h2 className="mt-1 text-[16px] font-semibold tracking-[-0.015em] text-[#111315]">
                    {r.title}
                  </h2>
                  <p className="pf-num mt-0.5 text-[12px] text-[#6E737A]">
                    Source request: {r.purchaseRequest?.title ?? '—'} · deadline{' '}
                    {formatDate(r.responseDeadline)}
                  </p>
                </div>

                {r.selectedQuoteId ? (
                  <Link href="/orders" className="pf-btn pf-btn-primary">
                    <span>Continue to purchase order</span>
                    <ArrowUpRightIcon size={13} />
                  </Link>
                ) : null}
              </div>

              <div className="grid gap-5 p-5 lg:grid-cols-[.75fr_1.25fr]">
                <div>
                  <div className="pf-label">Invited suppliers</div>
                  <div className="mt-3 space-y-2">
                    {r.invitations?.length ? (
                      r.invitations.map((i: any) => (
                        <div
                          key={i.id}
                          className="flex items-center justify-between gap-3 rounded-[8px] border border-[#E4E4E0] bg-[#FAF9F7] px-3.5 py-2.5"
                        >
                          <div className="text-[12.5px] font-medium text-[#111315]">
                            {i.vendor.displayName}
                          </div>
                          <StatusBadge value={i.status} />
                        </div>
                      ))
                    ) : (
                      <div className="text-[12px] text-[#6E737A]">
                        No suppliers invited.
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="pf-label">Commercial comparison</div>
                  {r.quotes?.length ? (
                    <div className="mt-3 overflow-x-auto">
                      <Table>
                        <thead>
                          <tr>
                            <Th>Supplier</Th>
                            <Th className="text-right">Total</Th>
                            <Th className="text-right">Lead</Th>
                            <Th>Terms</Th>
                            <Th>Valid until</Th>
                            <Th>Decision</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.quotes.map((q: any) => (
                            <tr key={q.id}>
                              <Td>
                                <div className="font-semibold text-[#111315]">
                                  {q.vendor.displayName}
                                </div>
                                <div className="pf-mono mt-0.5 text-[11px] text-[#6E737A]">
                                  {q.referenceNumber}
                                </div>
                              </Td>
                              <Td className="pf-num whitespace-nowrap text-right font-semibold text-[#111315]">
                                {formatCurrency(q.totalCents)}
                              </Td>
                              <Td className="pf-num whitespace-nowrap text-right">
                                {q.leadTimeDays ?? '—'} days
                              </Td>
                              <Td>{q.paymentTerms ?? '—'}</Td>
                              <Td className="pf-num whitespace-nowrap">
                                {formatDate(q.validUntil)}
                              </Td>
                              <Td>
                                {q.status === 'SUBMITTED' &&
                                r.status === 'OPEN' ? (
                                  <button
                                    type="button"
                                    className="pf-btn pf-btn-primary pf-btn-sm"
                                    disabled={select.isPending}
                                    onClick={() =>
                                      select.mutate({
                                        rfqId: r.id,
                                        quoteId: q.id,
                                      })
                                    }
                                  >
                                    <CheckIcon size={12} />
                                    <span>Select</span>
                                  </button>
                                ) : (
                                  <StatusBadge value={q.status} />
                                )}
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  ) : (
                    <div className="mt-3 rounded-[8px] border border-dashed border-[#CFCFC9] bg-[#FAF9F7] p-5 text-[12px] text-[#6E737A]">
                      No quotations recorded for this event yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}

        {select.error ? <ErrorNotice message={select.error.message} /> : null}
      </section>
    </div>
  );
}
