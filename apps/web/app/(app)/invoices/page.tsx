'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatCurrency, formatDate, formatDateTime } from '../../../lib/format';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { AttachmentPanel } from '../../../components/attachment-panel';
import {
  ArrowUpRightIcon,
  CheckIcon,
  LayersMatchIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  UploadIcon,
  XIcon,
} from '../../../components/icons';

export default function InvoicesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const invoices = useQuery({ queryKey: ['invoices'], queryFn: api.invoices });
  const orders = useQuery({ queryKey: ['orders'], queryFn: api.orders });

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
        Number(item.quantityReceived) > 0
          ? String(item.quantityReceived)
          : '';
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
        eyebrow={
          user?.role === 'PROCUREMENT'
            ? 'Procurement · Supplier Invoice Intake'
            : 'Finance · Invoice Control'
        }
        title="Invoices"
        description="Record supplier invoices against received goods, verify 3-way match tolerances, and release approved payment commitments."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/three-way-match" className="pf-btn">
              <UploadIcon size={13} />
              <span>AI OCR Intake</span>
            </Link>
            <Link href="/three-way-match" className="pf-btn pf-btn-primary">
              <LayersMatchIcon size={13} className="text-[#DBEAFE]" />
              <span>AI 3-Way Match Audit</span>
              <ArrowUpRightIcon size={13} />
            </Link>
          </div>
        }
      />

      {canCreate ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="pf-card-title">Record supplier invoice</h2>
              <p className="pf-card-subtitle">
                Choose an issued or received PO to map billed quantities and
                prices.
              </p>
            </div>
            <span className="pf-step-dot">
              <ReceiptIcon size={13} />
            </span>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <select
              className="pf-input md:col-span-2"
              value={poId}
              onChange={(e) => choosePo(e.target.value)}
              aria-label="Choose an issued or received PO"
            >
              <option value="">Choose an issued / received PO…</option>
              {eligibleOrders.map((po: any) => (
                <option key={po.id} value={po.id}>
                  {po.number} · {po.vendor.displayName} ·{' '}
                  {formatCurrency(po.totalCents)}
                </option>
              ))}
            </select>
            <input
              className="pf-input pf-mono"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Supplier invoice number"
            />
            <input
              className="pf-input pf-num"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
            />
          </div>

          {selectedPo ? (
            <>
              <div className="mt-4 grid gap-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 sm:grid-cols-3">
                <div>
                  <div className="pf-label">Supplier</div>
                  <div className="mt-1 text-[13px] font-semibold text-[#0F172A]">
                    {selectedPo.vendor.displayName}
                  </div>
                </div>
                <div>
                  <div className="pf-label">PO value</div>
                  <div className="pf-num mt-1 text-[13px] font-semibold text-[#0F172A]">
                    {formatCurrency(selectedPo.totalCents)}
                  </div>
                </div>
                <div>
                  <div className="pf-label">Goods received</div>
                  <div className="pf-num mt-1 text-[13px] font-semibold text-[#0F172A]">
                    {selectedPo.items.reduce(
                      (s: number, i: any) => s + Number(i.quantityReceived),
                      0,
                    )}{' '}
                    units
                  </div>
                </div>
              </div>

              <div className="mt-4 overflow-hidden rounded-[8px] border border-[#E2E8F0]">
                <Table className="rounded-none border-0">
                  <thead>
                    <tr>
                      <Th>PO line</Th>
                      <Th className="text-right">Received</Th>
                      <Th>Invoice qty</Th>
                      <Th>Invoice unit price</Th>
                      <Th className="text-right">Line total</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPo.items.map((item: any) => {
                      const qty = Number(lineQty[item.id] || 0);
                      const unit = Number(linePrices[item.id] || 0);
                      return (
                        <tr key={item.id}>
                          <Td>
                            <div className="font-semibold text-[#0F172A]">
                              {item.description}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64748B]">
                              {item.unit}
                            </div>
                          </Td>
                          <Td className="pf-num text-right">
                            {Number(item.quantityReceived)}
                          </Td>
                          <Td>
                            <input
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
                          <Td>
                            <input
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
                          <Td className="pf-num whitespace-nowrap text-right font-semibold text-[#0F172A]">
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
                  <span>Tax (IDR)</span>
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
                  <div className="pf-label">Invoice total</div>
                  <div className="pf-num mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0F172A]">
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
                    <ReceiptIcon size={13} />
                    <span>
                      {create.isPending ? 'Submitting…' : 'Submit invoice'}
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
      <section className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF2F6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">Invoice register</h2>
            <p className="pf-card-subtitle">
              Select an invoice to review line reconciliation, control timeline,
              and attachments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="pf-select-inline"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter invoices by status"
            >
              <option value="ALL">
                All statuses ({invoices.data?.length ?? 0})
              </option>
              <option value="SUBMITTED">Submitted</option>
              <option value="MATCHING">Held / Matching</option>
              <option value="DISCREPANCY">Discrepancy</option>
              <option value="VERIFIED">Verified</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
            <label className="relative w-full sm:w-[220px]">
              <SearchIcon
                size={13}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
              />
              <input
                className="pf-input !py-1.5 pl-8 text-[12.5px]"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice, PO, vendor…"
                aria-label="Search invoices"
              />
            </label>
          </div>
        </div>

        {invoices.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-12 rounded" />
            <div className="pf-skeleton h-12 rounded" />
            <div className="pf-skeleton h-12 rounded" />
          </div>
        ) : !filteredInvoices.length ? (
          <div className="p-5">
            <EmptyNotice>
              {invoices.data?.length
                ? 'No invoices match the current filter.'
                : 'No supplier invoices have been recorded yet.'}
            </EmptyNotice>
          </div>
        ) : (
          <Table className="rounded-none border-0">
            <thead>
              <tr>
                <Th>Invoice #</Th>
                <Th>PO #</Th>
                <Th>Supplier</Th>
                <Th>Invoice date</Th>
                <Th>Status</Th>
                <Th>3-Way match</Th>
                <Th className="text-right">Total</Th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.map((invoice: any) => {
                const isSelected = activeInvoice?.id === invoice.id;
                return (
                  <tr
                    key={invoice.id}
                    onClick={() => setSelectedInvoiceId(invoice.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#EFF6FF]/65 shadow-[inset_3px_0_0_#2563EB]'
                        : ''
                    }`}
                  >
                    <Td className="pf-mono whitespace-nowrap font-semibold text-[#0F172A]">
                      {invoice.invoiceNumber}
                    </Td>
                    <Td className="pf-mono whitespace-nowrap text-[#475569]">
                      {invoice.purchaseOrder.number}
                    </Td>
                    <Td className="font-medium text-[#0F172A]">
                      {invoice.vendor.displayName}
                    </Td>
                    <Td className="pf-num whitespace-nowrap text-[#64748B]">
                      {formatDate(invoice.invoiceDate)}
                    </Td>
                    <Td>
                      <StatusBadge value={invoice.status} />
                    </Td>
                    <Td>
                      <StatusBadge value={invoice.matchResult} />
                    </Td>
                    <Td className="pf-num whitespace-nowrap text-right font-semibold text-[#0F172A]">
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
        <section className="pf-panel mt-5 overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-[#EEF2F6] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pf-mono text-[12px] font-semibold text-[#64748B]">
                  {activeInvoice.invoiceNumber}
                </span>
                <StatusBadge value={activeInvoice.status} />
                <StatusBadge value={activeInvoice.matchResult} />
              </div>
              <h2 className="mt-1 truncate text-[18px] font-semibold tracking-[-0.02em] text-[#0F172A]">
                {activeInvoice.vendor.displayName}
              </h2>
              <p className="pf-num mt-0.5 text-[12px] text-[#475569]">
                PO <span className="pf-mono">{activeInvoice.purchaseOrder.number}</span>{' '}
                · dated {formatDate(activeInvoice.invoiceDate)} · total{' '}
                <strong className="text-[#0F172A]">
                  {formatCurrency(activeInvoice.totalCents)}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/three-way-match?invoice=${encodeURIComponent(activeInvoice.id)}`}
                className="pf-btn"
              >
                <LayersMatchIcon size={13} />
                <span>Inspect audit</span>
              </Link>
              {canVerify && activeInvoice.status === 'SUBMITTED' ? (
                <button
                  type="button"
                  className="pf-btn"
                  disabled={verify.isPending}
                  onClick={() => verify.mutate(activeInvoice.id)}
                >
                  <ShieldIcon size={13} />
                  <span>
                    {verify.isPending ? 'Verifying…' : 'Run three-way match'}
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
                  <CheckIcon size={13} />
                  <span>
                    {approve.isPending ? 'Approving…' : 'Approve invoice'}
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
                  <XIcon size={13} />
                  <span>Reject</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 p-5">
            {activeInvoice.matchingNotes ? (
              <div
                className={`rounded-[8px] border p-3.5 ${
                  activeInvoice.matchResult === 'DISCREPANCY'
                    ? 'border-[#FECACA] bg-[#FEF2F2]'
                    : 'border-[#BBF7D0] bg-[#F0FDF4]'
                }`}
              >
                <div className="pf-label text-[#0F172A]">Matching notes</div>
                <pre className="mt-1.5 whitespace-pre-wrap font-sans text-[12px] leading-[1.5] text-[#26292E]">
                  {activeInvoice.matchingNotes}
                </pre>
              </div>
            ) : null}

            {activeInvoice.rejectionReason ? (
              <div className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#DC2626]">
                <strong>Rejection reason:</strong>{' '}
                {activeInvoice.rejectionReason}
              </div>
            ) : null}

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <Table>
                <thead>
                  <tr>
                    <Th>Line</Th>
                    <Th className="text-right">Qty</Th>
                    <Th className="text-right">Unit price</Th>
                    <Th className="text-right">Amount</Th>
                  </tr>
                </thead>
                <tbody>
                  {activeInvoice.items.map((item: any) => (
                    <tr key={item.id}>
                      <Td>
                        <div className="font-semibold text-[#0F172A]">
                          {item.description}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#64748B]">
                          {item.unit}
                        </div>
                      </Td>
                      <Td className="pf-num text-right">
                        {Number(item.quantityInvoiced)}
                      </Td>
                      <Td className="pf-num whitespace-nowrap text-right">
                        {formatCurrency(item.unitPriceCents)}
                      </Td>
                      <Td className="pf-num whitespace-nowrap text-right font-semibold text-[#0F172A]">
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
                  <div className="pf-label">Control timeline</div>
                  <div className="mt-3 space-y-2 text-[12px]">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#64748B]">Submitted</span>
                      <span className="pf-num font-semibold text-[#0F172A]">
                        {formatDateTime(activeInvoice.submittedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#64748B]">Verified</span>
                      <span className="pf-num font-semibold text-[#0F172A]">
                        {formatDateTime(activeInvoice.verifiedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#64748B]">Approved</span>
                      <span className="pf-num font-semibold text-[#0F172A]">
                        {formatDateTime(activeInvoice.approvedAt)}
                      </span>
                    </div>
                    {activeInvoice.rejectedAt ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-[#64748B]">Rejected</span>
                        <span className="pf-num font-semibold text-[#DC2626]">
                          {formatDateTime(activeInvoice.rejectedAt)}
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
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0F172A]/35 p-4 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setRejectId('');
              setRejectReason('');
            }
          }}
        >
          <div className="w-full max-w-[500px] rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <h3 className="text-[16px] font-semibold text-[#0F172A]">
              Reject invoice
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-[1.5] text-[#475569]">
              A rejection reason is recorded in the invoice and audit trail.
            </p>
            <textarea
              className="pf-input mt-4 min-h-[110px] resize-y"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain the discrepancy or required correction…"
            />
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
                disabled={!rejectReason.trim() || reject.isPending}
                onClick={() =>
                  reject.mutate({ id: rejectId, reason: rejectReason.trim() })
                }
              >
                {reject.isPending ? 'Rejecting…' : 'Reject invoice'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
