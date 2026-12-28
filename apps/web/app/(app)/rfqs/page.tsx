'use client';
import { useLanguage } from '../../../components/language';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '../../../lib/api';
import { Ribbons } from '../../../components/ribbons';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { CheckIcon, ChevronRightIcon } from '../../../components/icons';
import { formatCurrency, formatDate } from '../../../lib/format';

type SourcingStep = 'CREATE' | 'INVITE' | 'QUOTE';

export default function RfqsPage() {
  const { tr, lang } = useLanguage();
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

  const [step, setStep] = useState<SourcingStep>('CREATE');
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
      setStep('INVITE');
      await qc.invalidateQueries({ queryKey: ['rfqs'] });
      await qc.invalidateQueries({ queryKey: ['requests', 'approved'] });
    },
  });

  const invite = useMutation({
    mutationFn: () => api.inviteVendors(inviteRfqId, selectedVendorIds),
    onSuccess: async () => {
      setSelectedVendorIds([]);
      setRfqId(inviteRfqId);
      setStep('QUOTE');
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
        rationale: tr(
          'Commercial comparison completed in procurement workspace.',
        ),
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
        <span>{tr('Loading sourcing workspace…')}</span>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow={tr('Sourcing')}
        title={tr('RFQs & quote comparison')}
        description={tr('Invite suppliers, compare quotes and award a bid.')}
      />

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <Ribbons compact />
          <div className="pf-metric-label">{tr('Open RFQs')}</div>
          <div className="pf-metric-value">{openOptions.length}</div>
          <div className="pf-metric-note">{tr('Active sourcing events')}</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Quotes received')}</div>
          <div className="pf-metric-value">
            {rows.reduce((s: number, r: any) => s + r.quotes.length, 0)}
          </div>
          <div className="pf-metric-note">{tr('Across current RFQs')}</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Awards')}</div>
          <div className="pf-metric-value text-accent">
            {rows.reduce(
              (s: number, r: any) =>
                s + r.quotes.filter((q: any) => q.status === 'SELECTED').length,
              0,
            )}
          </div>
          <div className="pf-metric-note">{tr('Selected supplier bids')}</div>
        </div>
      </section>

      {/* Single Stepped Sourcing Workbench (1 primary CTA at a time) */}
      <section className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line-subtle bg-subtle px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">{tr('Sourcing actions')}</h2>
            <p className="pf-card-subtitle">
              {tr(
                'Progress demand from RFQ creation through supplier invitation and bid entry.',
              )}
            </p>
          </div>
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-line bg-muted p-1"
            role="tablist"
            aria-label={tr('Sourcing workflow step')}
          >
            {(
              [
                ['CREATE', tr('1. Create RFQ')],
                ['INVITE', tr('2. Invite suppliers')],
                ['QUOTE', tr('3. Record quote')],
              ] as Array<[SourcingStep, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={step === key}
                onClick={() => setStep(key)}
                className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                  step === key
                    ? 'border border-line bg-surface text-ink'
                    : 'border border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5">
          {step === 'CREATE' ? (
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="pf-field">
                <span>{tr('Approved purchase request')}</span>
                <select
                  className="pf-input"
                  value={requestId}
                  onChange={(e) => setRequestId(e.target.value)}
                >
                  <option value="">{tr('Select approved request…')}</option>
                  {eligibleRequests.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={!requestId || createRfq.isPending}
                className="pf-btn pf-btn-primary"
                onClick={() => createRfq.mutate()}
              >
                <span>
                  {createRfq.isPending ? tr('Creating…') : tr('Create RFQ')}
                </span>
              </button>

              {createRfq.error ? (
                <div className="sm:col-span-2">
                  <ErrorNotice message={createRfq.error.message} />
                </div>
              ) : null}
            </div>
          ) : step === 'INVITE' ? (
            <div className="space-y-4">
              <label className="pf-field max-w-[460px]">
                <span>{tr('Open RFQ')}</span>
                <select
                  className="pf-input"
                  value={inviteRfqId}
                  onChange={(e) => {
                    setInviteRfqId(e.target.value);
                    setSelectedVendorIds([]);
                  }}
                >
                  <option value="">{tr('Select open RFQ…')}</option>
                  {openOptions.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.number} · {r.title}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <div className="pf-field-label mb-2">
                  {tr('Suppliers to invite')}
                </div>
                {!vendors.data?.length ? (
                  <EmptyNotice>
                    {tr('No active suppliers configured.')}
                  </EmptyNotice>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {vendors.data.map((v: any) => (
                      <label
                        key={v.id}
                        className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-sm border border-line bg-subtle px-3 py-2 transition-colors hover:border-line-strong"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--accent)]"
                          disabled={!inviteRfqId}
                          checked={selectedVendorIds.includes(v.id)}
                          onChange={() => toggleVendor(v.id)}
                        />
                        <span className="text-sm font-medium text-ink">
                          {v.displayName}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={
                  !inviteRfqId || !selectedVendorIds.length || invite.isPending
                }
                className="pf-btn pf-btn-primary"
                onClick={() => invite.mutate()}
              >
                {invite.isPending
                  ? tr('Inviting…')
                  : tr('Invite selected suppliers')}
              </button>

              {invite.error ? (
                <ErrorNotice message={invite.error.message} />
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="pf-field">
                  <span>{tr('Open RFQ')}</span>
                  <select
                    className="pf-input"
                    value={rfqId}
                    onChange={(e) => {
                      setRfqId(e.target.value);
                      setVendorId('');
                      const r = rows.find((x: any) => x.id === e.target.value);
                      setQuoteItems(r?.items ?? []);
                      setPrices({});
                    }}
                  >
                    <option value="">{tr('Select open RFQ…')}</option>
                    {openOptions.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.number} · {r.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pf-field">
                  <span>{tr('Invited supplier')}</span>
                  <select
                    className="pf-input"
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                  >
                    <option value="">{tr('Select invited supplier…')}</option>
                    {invited.map((i: any) => (
                      <option key={i.vendorId} value={i.vendorId}>
                        {i.vendor.displayName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {quoteItems.length ? (
                <>
                  <div className="space-y-2">
                    {quoteItems.map((i: any) => (
                      <div
                        key={i.id}
                        className="grid gap-2 border-b border-line-subtle pb-3 md:grid-cols-[1fr_100px_180px] md:items-end"
                      >
                        <div>
                          <div className="text-sm font-medium text-ink">
                            {i.description}
                          </div>
                          <div className="pf-num text-xs text-ink-tertiary">
                            {Number(i.quantity)} {i.unit}
                          </div>
                        </div>
                        <label className="pf-field">
                          <span>{tr('Qty')}</span>
                          <input
                            className="pf-input pf-num"
                            value={Number(i.quantity)}
                            readOnly
                          />
                        </label>
                        <label className="pf-field">
                          <span>{tr('Unit price (IDR)')}</span>
                          <input
                            className="pf-input pf-num"
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={prices[i.id] ?? ''}
                            onChange={(e) =>
                              setPrices({ ...prices, [i.id]: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="pf-field">
                      <span>{tr('Quote reference #')}</span>
                      <input
                        className="pf-input pf-mono"
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        placeholder="QT-2026-..."
                      />
                    </label>
                    <label className="pf-field">
                      <span>{tr('Valid until')}</span>
                      <input
                        className="pf-input pf-num"
                        type="date"
                        min={new Date().toISOString().slice(0, 10)}
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                      />
                    </label>
                    <label className="pf-field">
                      <span>{tr('Lead time (days)')}</span>
                      <input
                        className="pf-input pf-num"
                        type="number"
                        min="0"
                        value={leadTime}
                        onChange={(e) => setLeadTime(e.target.value)}
                      />
                    </label>
                    <label className="pf-field">
                      <span>{tr('Payment terms')}</span>
                      <input
                        className="pf-input"
                        value={payment}
                        onChange={(e) => setPayment(e.target.value)}
                      />
                    </label>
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
                    className="pf-btn pf-btn-primary"
                    onClick={() => createQuote.mutate()}
                  >
                    {createQuote.isPending
                      ? tr('Recording…')
                      : tr('Record quotation')}
                  </button>
                </>
              ) : (
                <div className="pf-empty">
                  <span className="pf-empty-mark" aria-hidden="true">
                    —
                  </span>
                  <p>
                    {tr(
                      'Choose an open RFQ and invited supplier to load its line items.',
                    )}
                  </p>
                </div>
              )}

              {createQuote.error ? (
                <ErrorNotice message={createQuote.error.message} />
              ) : null}
            </div>
          )}
        </div>
      </section>

      <section className="mt-5 space-y-5">
        {!rows.length ? (
          <EmptyNotice>{tr('No sourcing events yet.')}</EmptyNotice>
        ) : (
          rows.map((r: any) => (
            <div key={r.id} className="pf-panel overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line-subtle px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="pf-mono text-xs font-semibold text-ink-tertiary">
                      {r.number}
                    </span>
                    <StatusBadge value={r.status} />
                  </div>
                  <h2 className="mt-1 text-md font-semibold tracking-[-0.015em] text-ink">
                    {r.title}
                  </h2>
                  <p className="pf-num mt-0.5 text-xs text-ink-tertiary">
                    {tr('Source request:')} {r.purchaseRequest?.title ?? '—'}{' '}
                    {tr('· deadline')} {formatDate(r.responseDeadline, lang)}
                  </p>
                </div>

                {r.selectedQuoteId ? (
                  <Link href="/orders" className="pf-btn">
                    <span>{tr('Continue to purchase order')}</span>
                    <ChevronRightIcon size={14} />
                  </Link>
                ) : null}
              </div>

              <div className="grid gap-5 p-5 lg:grid-cols-[.75fr_1.25fr]">
                <div>
                  <div className="pf-label">{tr('Invited suppliers')}</div>
                  <div className="mt-3 divide-y divide-line-subtle border-y border-line-subtle">
                    {r.invitations?.length ? (
                      r.invitations.map((i: any) => (
                        <div
                          key={i.id}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <div className="text-sm font-medium text-ink">
                            {i.vendor.displayName}
                          </div>
                          <StatusBadge value={i.status} />
                        </div>
                      ))
                    ) : (
                      <div className="py-3 text-sm text-ink-tertiary">
                        {tr('No suppliers invited.')}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="pf-label">{tr('Commercial comparison')}</div>
                  {r.quotes?.length ? (
                    <div className="mt-3 overflow-x-auto">
                      <Table className="pf-records pf-records-lines">
                        <thead>
                          <tr>
                            <Th>{tr('Supplier')}</Th>
                            <Th className="text-right">{tr('Total')}</Th>
                            <Th className="text-right">{tr('Lead')}</Th>
                            <Th>{tr('Terms')}</Th>
                            <Th>{tr('Valid until')}</Th>
                            <Th>{tr('Decision')}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.quotes.map((q: any) => (
                            <tr key={q.id}>
                              <Td label={tr('Supplier')}>
                                <div className="font-semibold text-ink">
                                  {q.vendor.displayName}
                                </div>
                                <div className="pf-mono mt-0.5 text-xs text-ink-tertiary">
                                  {q.referenceNumber}
                                </div>
                              </Td>
                              <Td
                                label={tr('Total')}
                                className="pf-num whitespace-nowrap text-right font-semibold text-ink"
                              >
                                {formatCurrency(q.totalCents)}
                              </Td>
                              <Td
                                label={tr('Lead')}
                                className="pf-num whitespace-nowrap text-right"
                              >
                                {q.leadTimeDays ?? '—'} {tr('days')}
                              </Td>
                              <Td label={tr('Terms')}>
                                {q.paymentTerms ?? '—'}
                              </Td>
                              <Td
                                label={tr('Valid until')}
                                className="pf-num whitespace-nowrap"
                              >
                                {formatDate(q.validUntil, lang)}
                              </Td>
                              <Td label={tr('Decision')}>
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
                                    <CheckIcon size={13} />
                                    <span>{tr('Award')}</span>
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
                    <div className="mt-3">
                      <EmptyNotice>
                        {tr('No quotations recorded for this event yet.')}
                      </EmptyNotice>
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
