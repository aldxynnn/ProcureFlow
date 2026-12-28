'use client';
import { useLanguage } from '../../../components/language';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
} from '../../../lib/format';
import { SupplierName } from '../../../components/supplier-name';
import { focusRecord } from '../../../lib/focus-record';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { AttachmentPanel } from '../../../components/attachment-panel';
import {
  CheckIcon,
  ChevronRightIcon,
  LayersMatchIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  XIcon,
} from '../../../components/icons';

export default function InvoicesPage() {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const invoices = useQuery({ queryKey: ['invoices'], queryFn: api.invoices });
  const orders = useQuery({ queryKey: ['orders'], queryFn: api.orders });

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [poId, setPoId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [tax, setTax] = useState('0');
  const [lineQty, setLineQty] = useState<Record<string, string>>({});
  const [linePrices, setLinePrices] = useState<Record<string, string>>({});
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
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

  function inspectRecord(id: string) {
    setSelectedInvoiceId(id);
    focusRecord('record-detail');
  }
  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (invoices.data ?? []).filter((inv: any) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.purchaseOrder.number.toLowerCase().includes(q) ||
        inv.vendor.displayName.toLowerCase().includes(q)
      );
    });
  }, [invoices.data, statusFilter, search]);

  const activeInvoice = useMemo(() => {
    if (selectedInvoiceId) {
      const found = filteredInvoices.find(
        (inv: any) => inv.id === selectedInvoiceId,
      );
      if (found) return found;
    }
    return filteredInvoices[0] ?? null;
  }, [filteredInvoices, selectedInvoiceId]);

  const invalidate = async () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['invoices'] }),
      qc.invalidateQueries({ queryKey: ['orders'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['budgets'] }),
      qc.invalidateQueries({ queryKey: ['audit'] }),
      qc.invalidateQueries({ queryKey: ['match-audits'] }),
    ]);

  const eligibleOrders = useMemo(
    () =>
      (orders.data ?? []).filter((o: any) =>
        ['ISSUED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED'].includes(o.status),
      ),
    [orders.data],
  );
  const selectedPo = eligibleOrders.find((o: any) => o.id === poId);

  function choosePo(id: string) {
    setPoId(id);
    const po = eligibleOrders.find((o: any) => o.id === id);
    const nextQty: Record<string, string> = {};
    const nextPrices: Record<string, string> = {};
    (po?.items ?? []).forEach((item: any) => {
      nextQty[item.id] =
        Number(item.quantityReceived) > 0 ? String(item.quantityReceived) : '';
      nextPrices[item.id] = (Number(item.unitPriceCents) / 100).toFixed(0);
    });
    setLineQty(nextQty);
    setLinePrices(nextPrices);
  }

  const create = useMutation({
    mutationFn: () =>
      api.createInvoice({
        purchaseOrderId: poId,
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        tax: Number(tax || 0),
        items: (selectedPo?.items ?? [])
          .filter((item: any) => Number(lineQty[item.id]) > 0)
          .map((item: any) => ({
            purchaseOrderItemId: item.id,
            quantityInvoiced: Number(lineQty[item.id]),
            unitPrice: Number(linePrices[item.id] || 0),
          })),
      }),
    onSuccess: async (created: any) => {
      setPoId('');
      setInvoiceNumber('');
      setTax('0');
      setLineQty({});
      setLinePrices({});
      setShowCreateForm(false);
      if (created?.id) setSelectedInvoiceId(created.id);
      await invalidate();
    },
  });

  const verify = useMutation({
    mutationFn: (id: string) => api.verifyInvoice(id),
    onSuccess: invalidate,
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.approveInvoice(id),
    onSuccess: invalidate,
  });

  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.rejectInvoice(id, reason),
    onSuccess: async () => {
      setRejectId('');
      setRejectReason('');
      await invalidate();
    },
  });

  const canVerify = user?.role === 'FINANCE' || user?.role === 'ADMIN';
  const canCreate =
    user?.role === 'FINANCE' ||
    user?.role === 'PROCUREMENT' ||
    user?.role === 'ADMIN';
  const errors = [
    invoices.error,
    orders.error,
    create.error,
    verify.error,
    approve.error,
    reject.error,
  ].filter(Boolean) as Error[];

  const subtotal = (selectedPo?.items ?? []).reduce(
    (sum: number, item: any) =>
      sum + Number(lineQty[item.id] || 0) * Number(linePrices[item.id] || 0),
    0,
  );

  return (
    <div className="max-w-[1400px]">
      <PageHeader
        eyebrow={tr('Accounts payable')}
        title={tr('Invoices')}
        description={tr(
          'Match supplier invoices to received goods before payment.',
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canCreate ? (
              <button
                type="button"
                className="pf-btn"
                aria-expanded={showCreateForm}
                onClick={() => setShowCreateForm((v) => !v)}
              >
                <PlusIcon size={14} />
                <span>
                  {showCreateForm
                    ? tr('Hide invoice form')
                    : tr('Record invoice')}
                </span>
              </button>
            ) : null}
            <Link href="/three-way-match" className="pf-btn pf-btn-primary">
              <LayersMatchIcon size={14} />
              <span>{tr('AI 3-Way Match Audit')}</span>
              <ChevronRightIcon size={14} />
            </Link>
          </div>
        }
      />

      {canCreate && showCreateForm ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
            <div>
              <h2 className="pf-card-title">{tr('Record supplier invoice')}</h2>
              <p className="pf-card-subtitle">
                {tr(
                  'Choose an issued or received PO to map billed quantities and prices.',
                )}
              </p>
            </div>
            <button
              type="button"
              className="pf-icon-btn"
              aria-label={tr('Close record invoice panel')}
              onClick={() => setShowCreateForm(false)}
            >
              <XIcon size={15} />
            </button>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <label className="pf-field md:col-span-2">
              <span>{tr('Purchase order')}</span>
              <select
                className="pf-input"
                value={poId}
                onChange={(e) => choosePo(e.target.value)}
              >
                <option value="">
                  {tr('Choose an issued / received PO…')}
                </option>
                {eligibleOrders.map((po: any) => (
                  <option key={po.id} value={po.id}>
                    {po.number} · {po.vendor.displayName} ·{' '}
                    {formatCurrency(po.totalCents)}
                  </option>
                ))}
              </select>
            </label>

            <label className="pf-field">
              <span>{tr('Supplier invoice number')}</span>
              <input
                className="pf-input pf-mono"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="INV-2026-..."
              />
            </label>

            <label className="pf-field">
              <span>{tr('Invoice date')}</span>
              <input
                className="pf-input pf-num"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
            </label>
          </div>

          {selectedPo ? (
            <>
              <div className="mt-4 grid gap-3 border-y border-line-subtle bg-subtle px-4 py-3 sm:grid-cols-3">
                <div>
                  <div className="pf-label">{tr('Supplier')}</div>
                  <div className="mt-1 text-sm font-semibold text-ink">
                    {selectedPo.vendor.displayName}
                  </div>
                </div>
                <div>
                  <div className="pf-label">{tr('PO value')}</div>
                  <div className="pf-num mt-1 text-sm font-semibold text-ink">
                    {formatCurrency(selectedPo.totalCents)}
                  </div>
                </div>
                <div>
                  <div className="pf-label">{tr('Goods received')}</div>
                  <div className="pf-num mt-1 text-sm font-semibold text-ink">
                    {selectedPo.items.reduce(
                      (s: number, i: any) => s + Number(i.quantityReceived),
                      0,
                    )}{' '}
                    {tr('units')}
                  </div>
                </div>
              </div>

              <div className="mt-4 border-b border-line-subtle">
                <Table flat className="pf-records pf-records-lines">
                  <thead>
                    <tr>
                      <Th>{tr('PO line')}</Th>
                      <Th className="text-right">{tr('Received')}</Th>
                      <Th>{tr('Invoice qty')}</Th>
                      <Th>{tr('Invoice unit price')}</Th>
                      <Th className="text-right">{tr('Line total')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPo.items.map((item: any) => {
                      const qty = Number(lineQty[item.id] || 0);
                      const unit = Number(linePrices[item.id] || 0);
                      return (
                        <tr key={item.id}>
                          <Td label={tr('PO line')}>
                            <div className="font-semibold text-ink">
                              {item.description}
                            </div>
                            <div className="mt-0.5 text-xs text-ink-tertiary">
                              {item.unit}
                            </div>
                          </Td>
                          <Td
                            label={tr('Received')}
                            className="pf-num text-right"
                          >
                            {Number(item.quantityReceived)}
                          </Td>
                          <Td label={tr('Invoice qty')}>
                            <input
                              aria-label={tr(
                                'Invoice quantity for {0}',
                                item.description,
                              )}
                              className="pf-input pf-num max-w-[140px]"
                              type="number"
                              min="0"
                              max={Number(item.quantityReceived)}
                              step="0.0001"
                              value={lineQty[item.id] ?? ''}
                              onChange={(e) =>
                                setLineQty((current) => ({
                                  ...current,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </Td>
                          <Td label={tr('Invoice unit price')}>
                            <input
                              aria-label={tr(
                                'Invoice unit price for {0}',
                                item.description,
                              )}
                              className="pf-input pf-num max-w-[170px]"
                              type="number"
                              min="0"
                              step="1"
                              value={linePrices[item.id] ?? ''}
                              onChange={(e) =>
                                setLinePrices((current) => ({
                                  ...current,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </Td>
                          <Td
                            label={tr('Line total')}
                            className="pf-num whitespace-nowrap text-right font-semibold text-ink"
                          >
                            {formatCurrency(Math.round(qty * unit * 100))}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>

              <div className="mt-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
                <label className="pf-field">
                  <span>{tr('Tax (IDR)')}</span>
                  <input
                    className="pf-input pf-num w-[180px]"
                    type="number"
                    min="0"
                    step="1"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                  />
                </label>

                <div className="text-right">
                  <div className="pf-label">{tr('Invoice total')}</div>
                  <div className="pf-num mt-1 text-lg font-semibold tracking-[-0.025em] text-ink">
                    {formatCurrency(
                      Math.round(subtotal * 100) +
                        Math.round(Number(tax || 0) * 100),
                    )}
                  </div>
                  <button
                    type="button"
                    className="pf-btn pf-btn-primary mt-3"
                    disabled={
                      !invoiceNumber.trim() ||
                      !(selectedPo.items ?? []).some(
                        (i: any) => Number(lineQty[i.id]) > 0,
                      ) ||
                      create.isPending
                    }
                    onClick={() => create.mutate()}
                  >
                    <ReceiptIcon size={14} />
                    <span>
                      {create.isPending
                        ? tr('Submitting…')
                        : tr('Submit invoice')}
                    </span>
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {errors.map((error, index) => (
        <div key={`${error.message}-${index}`} className="mb-4">
          <ErrorNotice message={error.message} />
        </div>
      ))}

      {/* Invoice Register Table */}
      <section id="records" className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">{tr('Invoice register')}</h2>
            <p className="pf-card-subtitle">
              {tr('Select an invoice to view its line items and history.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="pf-select-inline"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={tr('Filter invoices by status')}
            >
              <option value="ALL">
                {tr('All statuses (')}
                {invoices.data?.length ?? 0})
              </option>
              <option value="SUBMITTED">{tr('Submitted')}</option>
              <option value="MATCHING">{tr('Held / Matching')}</option>
              <option value="DISCREPANCY">{tr('Discrepancy')}</option>
              <option value="VERIFIED">{tr('Verified')}</option>
              <option value="APPROVED">{tr('Approved')}</option>
              <option value="REJECTED">{tr('Rejected')}</option>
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
                placeholder={tr('Search invoice, PO, vendor…')}
                aria-label={tr('Search invoices')}
              />
            </label>
          </div>
        </div>

        {invoices.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-12" />
            <div className="pf-skeleton h-12" />
            <div className="pf-skeleton h-12" />
          </div>
        ) : !filteredInvoices.length ? (
          <div className="p-5">
            <EmptyNotice>
              {invoices.data?.length
                ? tr('No invoices match the current filter.')
                : tr('No supplier invoices have been recorded yet.')}
            </EmptyNotice>
          </div>
        ) : (
          <Table flat className="pf-records pf-records-invoices">
            <thead>
              <tr>
                <Th>{tr('Invoice #')}</Th>
                <Th>{tr('PO #')}</Th>
                <Th>{tr('Supplier')}</Th>
                <Th>{tr('Invoice date')}</Th>
                <Th>{tr('Status')}</Th>
                <Th>{tr('3-Way match')}</Th>
                <Th className="text-right">{tr('Total')}</Th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.map((invoice: any) => {
                const isSelected = activeInvoice?.id === invoice.id;
                return (
                  <tr
                    key={invoice.id}
                    tabIndex={0}
                    aria-selected={isSelected}
                    onClick={() => inspectRecord(invoice.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectRecord(invoice.id);
                      }
                    }}
                    className={`is-selectable ${isSelected ? 'is-selected' : ''}`}
                  >
                    <Td
                      label={tr('Invoice')}
                      className="pf-mono whitespace-nowrap font-semibold text-ink"
                    >
                      {invoice.invoiceNumber}
                    </Td>
                    <Td
                      label={tr('Order')}
                      className="pf-mono whitespace-nowrap text-ink-secondary"
                    >
                      {invoice.purchaseOrder.number}
                    </Td>
                    <Td label={tr('Supplier')} className="font-medium text-ink">
                      <SupplierName name={invoice.vendor.displayName} />
                    </Td>
                    <Td
                      label={tr('Date')}
                      className="pf-num whitespace-nowrap text-ink-tertiary"
                    >
                      {formatDate(invoice.invoiceDate, lang)}
                    </Td>
                    <Td label={tr('Status')}>
                      <StatusBadge value={invoice.status} />
                    </Td>
                    <Td label={tr('Match')}>
                      <StatusBadge value={invoice.matchResult} />
                    </Td>
                    <Td
                      label={tr('Total')}
                      className="pf-num whitespace-nowrap text-right font-semibold text-ink"
                    >
                      {formatCurrency(invoice.totalCents)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>

      {/* Selected Invoice Inspector */}
      {activeInvoice ? (
        <section
          id="record-detail"
          tabIndex={-1}
          className="pf-panel pf-record-detail mt-5 overflow-hidden"
        >
          <a className="pf-record-back pf-link" href="#records">
            {tr('↑ Back to invoices')}
          </a>
          <div className="flex flex-col gap-4 border-b border-line-subtle px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pf-mono text-xs font-semibold text-ink-tertiary">
                  {activeInvoice.invoiceNumber}
                </span>
                <StatusBadge value={activeInvoice.status} />
                <StatusBadge value={activeInvoice.matchResult} />
              </div>
              <h2 className="mt-1 truncate text-lg font-semibold tracking-[-0.02em] text-ink">
                {activeInvoice.vendor.displayName}
              </h2>
              <p className="pf-num mt-0.5 text-sm text-ink-secondary">
                PO{' '}
                <span className="pf-mono">
                  {activeInvoice.purchaseOrder.number}
                </span>{' '}
                {tr('· dated')} {formatDate(activeInvoice.invoiceDate, lang)}{' '}
                {tr('· total')}{' '}
                <strong className="text-ink">
                  {formatCurrency(activeInvoice.totalCents)}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/three-way-match?invoice=${encodeURIComponent(activeInvoice.id)}`}
                className="pf-btn"
              >
                <LayersMatchIcon size={14} />
                <span>{tr('Inspect audit')}</span>
              </Link>
              {canVerify && activeInvoice.status === 'SUBMITTED' ? (
                <button
                  type="button"
                  className="pf-btn"
                  disabled={verify.isPending}
                  onClick={() => verify.mutate(activeInvoice.id)}
                >
                  <ShieldIcon size={14} />
                  <span>
                    {verify.isPending
                      ? tr('Verifying…')
                      : tr('Run three-way match')}
                  </span>
                </button>
              ) : null}
              {canVerify && activeInvoice.status === 'VERIFIED' ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(activeInvoice.id)}
                >
                  <CheckIcon size={14} />
                  <span>
                    {approve.isPending
                      ? tr('Approving…')
                      : tr('Approve invoice')}
                  </span>
                </button>
              ) : null}
              {canVerify &&
              ['SUBMITTED', 'DISCREPANCY'].includes(activeInvoice.status) ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-danger"
                  onClick={() => {
                    setRejectId(activeInvoice.id);
                    setRejectReason(activeInvoice.rejectionReason ?? '');
                  }}
                >
                  <XIcon size={14} />
                  <span>{tr('Reject')}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 p-5">
            {activeInvoice.matchingNotes ? (
              <div
                className={`rounded-sm border p-3.5 ${
                  activeInvoice.matchResult === 'DISCREPANCY'
                    ? 'border-danger-border bg-danger-soft'
                    : 'border-success-border bg-success-soft'
                }`}
              >
                <div className="pf-label text-ink">{tr('Matching notes')}</div>
                <pre className="mt-1.5 whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-secondary">
                  {activeInvoice.matchingNotes}
                </pre>
              </div>
            ) : null}

            {activeInvoice.rejectionReason ? (
              <div className="rounded-sm border border-danger-border bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
                <strong>{tr('Rejection reason:')}</strong>{' '}
                {activeInvoice.rejectionReason}
              </div>
            ) : null}

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <Table className="pf-records pf-records-lines">
                <thead>
                  <tr>
                    <Th>{tr('Line')}</Th>
                    <Th className="text-right">{tr('Qty')}</Th>
                    <Th className="text-right">{tr('Unit price')}</Th>
                    <Th className="text-right">{tr('Amount')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {activeInvoice.items.map((item: any) => (
                    <tr key={item.id}>
                      <Td label={tr('Line')}>
                        <div className="font-semibold text-ink">
                          {item.description}
                        </div>
                        <div className="mt-0.5 text-xs text-ink-tertiary">
                          {item.unit}
                        </div>
                      </Td>
                      <Td label={tr('Qty')} className="pf-num text-right">
                        {Number(item.quantityInvoiced)}
                      </Td>
                      <Td
                        label={tr('Unit price')}
                        className="pf-num whitespace-nowrap text-right"
                      >
                        {formatCurrency(item.unitPriceCents)}
                      </Td>
                      <Td
                        label={tr('Amount')}
                        className="pf-num whitespace-nowrap text-right font-semibold text-ink"
                      >
                        {formatCurrency(
                          Math.round(
                            Number(item.quantityInvoiced) *
                              Number(item.unitPriceCents),
                          ),
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>

              <div className="min-w-0 space-y-4">
                <div className="pf-panel-soft p-4">
                  <div className="pf-label">{tr('Control timeline')}</div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-tertiary">
                        {tr('Submitted')}
                      </span>
                      <span className="pf-num font-semibold text-ink">
                        {formatDateTime(activeInvoice.submittedAt, lang)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-tertiary">
                        {tr('Verified')}
                      </span>
                      <span className="pf-num font-semibold text-ink">
                        {formatDateTime(activeInvoice.verifiedAt, lang)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-ink-tertiary">
                        {tr('Approved')}
                      </span>
                      <span className="pf-num font-semibold text-ink">
                        {formatDateTime(activeInvoice.approvedAt, lang)}
                      </span>
                    </div>
                    {activeInvoice.rejectedAt ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-ink-tertiary">
                          {tr('Rejected')}
                        </span>
                        <span className="pf-num font-semibold text-danger">
                          {formatDateTime(activeInvoice.rejectedAt, lang)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>

                <AttachmentPanel
                  entityType="Invoice"
                  entityId={activeInvoice.id}
                  canUpload={canCreate}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {rejectId ? (
        <div
          className="pf-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-invoice-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setRejectId('');
              setRejectReason('');
            }
          }}
        >
          <div className="pf-modal-panel w-full max-w-[480px] p-6">
            <h3
              id="reject-invoice-title"
              className="text-md font-semibold text-ink"
            >
              {tr('Reject invoice')}
            </h3>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {tr(
                'A rejection reason is recorded in the invoice and audit trail.',
              )}
            </p>
            <label className="pf-field mt-4">
              <span>{tr('Rejection reason')}</span>
              <textarea
                className="pf-input min-h-[110px] resize-y"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={tr(
                  'Explain the discrepancy or required correction…',
                )}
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
                {tr('Cancel')}
              </button>
              <button
                type="button"
                className="pf-btn pf-btn-danger"
                disabled={!rejectReason.trim() || reject.isPending}
                onClick={() =>
                  reject.mutate({ id: rejectId, reason: rejectReason.trim() })
                }
              >
                {reject.isPending ? tr('Rejecting…') : tr('Reject invoice')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
