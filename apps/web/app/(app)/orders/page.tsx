'use client';
import { useLanguage } from '../../../components/language';

import Link from 'next/link';
import { useMemo, useState } from 'react';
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
import { ErrorNotice, EmptyNotice } from '../../../components/notice';
import { AttachmentPanel } from '../../../components/attachment-panel';
import {
  CheckIcon,
  ChevronRightIcon,
  ReceiptIcon,
  SearchIcon,
  ShoppingCartIcon,
} from '../../../components/icons';

export default function OrdersPage() {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const orders = useQuery({ queryKey: ['orders'], queryFn: api.orders });
  const rfqs = useQuery({
    queryKey: ['rfqs'],
    queryFn: api.rfqs,
    enabled: user?.role === 'PROCUREMENT' || user?.role === 'ADMIN',
  });

  const [createQuoteId, setCreateQuoteId] = useState('');
  const [selectedPoId, setSelectedPoId] = useState('');
  const [receiptPoId, setReceiptPoId] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [receiptNote, setReceiptNote] = useState('');
  const [receiptItems, setReceiptItems] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['orders'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['invoices'] }),
      qc.invalidateQueries({ queryKey: ['budgets'] }),
      qc.invalidateQueries({ queryKey: ['audit'] }),
    ]);
  };

  const create = useMutation({
    mutationFn: () => api.createOrder(createQuoteId),
    onSuccess: async (created: any) => {
      setCreateQuoteId('');
      if (created?.id) setSelectedPoId(created.id);
      await invalidate();
    },
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.approveOrder(id),
    onSuccess: invalidate,
  });

  const issue = useMutation({
    mutationFn: (id: string) => api.issueOrder(id),
    onSuccess: invalidate,
  });

  const receipt = useMutation({
    mutationFn: (id: string) =>
      api.createReceipt(id, {
        receiptNumber: receiptNumber.trim() || undefined,
        note: receiptNote.trim() || undefined,
        items: Object.entries(receiptItems)
          .filter(([, value]) => Number(value) > 0)
          .map(([purchaseOrderItemId, quantityReceived]) => ({
            purchaseOrderItemId,
            quantityReceived: Number(quantityReceived),
          })),
      }),
    onSuccess: async () => {
      setReceiptPoId('');
      setReceiptNumber('');
      setReceiptNote('');
      setReceiptItems({});
      await invalidate();
    },
  });

  const selectedQuotes = useMemo(() => {
    const existing = new Set(
      (orders.data ?? []).map((po: any) => po.sourceQuote?.id).filter(Boolean),
    );
    return (rfqs.data ?? []).flatMap((rfq: any) =>
      (rfq.quotes ?? [])
        .filter(
          (quote: any) =>
            quote.status === 'SELECTED' && !existing.has(quote.id),
        )
        .map((quote: any) => ({ rfq, quote })),
    );
  }, [rfqs.data, orders.data]);

  function inspectRecord(id: string) {
    setSelectedPoId(id);
    focusRecord('record-detail');
  }
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (orders.data ?? []).filter((po: any) => {
      if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
      if (!q) return true;
      return (
        po.number.toLowerCase().includes(q) ||
        po.vendor.displayName.toLowerCase().includes(q) ||
        po.items.some((it: any) => it.description.toLowerCase().includes(q))
      );
    });
  }, [orders.data, statusFilter, search]);

  const activePo = useMemo(() => {
    if (selectedPoId) {
      const found = filteredOrders.find((po: any) => po.id === selectedPoId);
      if (found) return found;
    }
    return filteredOrders[0] ?? null;
  }, [filteredOrders, selectedPoId]);

  const allErrors = [
    orders.error,
    create.error,
    approve.error,
    issue.error,
    receipt.error,
  ].filter(Boolean) as Error[];

  const canApprove =
    user?.role === 'MANAGER' ||
    user?.role === 'FINANCE' ||
    user?.role === 'ADMIN';
  const canIssue = user?.role === 'PROCUREMENT' || user?.role === 'ADMIN';
  const canReceive = user?.role === 'PROCUREMENT' || user?.role === 'ADMIN';

  const activeOutstanding = activePo
    ? activePo.items.reduce(
        (sum: number, item: any) =>
          sum +
          Math.max(
            0,
            Number(item.quantityOrdered) - Number(item.quantityReceived),
          ),
        0,
      )
    : 0;
  const activeReceiptReady = activePo ? receiptPoId === activePo.id : false;

  return (
    <div className="max-w-[1400px]">
      <PageHeader
        eyebrow={tr('Purchasing')}
        title={tr('Purchase orders')}
        description={tr(
          'Issue orders, check deliveries and record incoming goods.',
        )}
        action={
          user?.role === 'PROCUREMENT' || user?.role === 'ADMIN' ? (
            <Link href="/rfqs" className="pf-btn">
              <span>{tr('Sourcing workspace')}</span>
              <ChevronRightIcon size={14} />
            </Link>
          ) : user?.role === 'MANAGER' ? (
            <Link href="/requests" className="pf-btn">
              <span>{tr('Approval queue')}</span>
              <ChevronRightIcon size={14} />
            </Link>
          ) : (
            <Link href="/invoices" className="pf-btn">
              <span>{tr('Invoice control')}</span>
              <ChevronRightIcon size={14} />
            </Link>
          )
        }
      />

      {canIssue && selectedQuotes.length > 0 ? (
        <section className="pf-panel mb-5 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="pf-card-title">
                {tr('Convert awarded quote to purchase order')}
              </div>
              <div className="pf-card-subtitle">
                {selectedQuotes.length} {tr('awarded quotation')}
                {lang === 'id' || selectedQuotes.length === 1 ? '' : 's'}{' '}
                {tr('ready for draft PO creation.')}
              </div>
            </div>

            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-end lg:w-auto lg:min-w-[440px]">
              <label className="pf-field flex-1">
                <span>{tr('Awarded quotation')}</span>
                <select
                  className="pf-input"
                  value={createQuoteId}
                  onChange={(e) => setCreateQuoteId(e.target.value)}
                >
                  <option value="">{tr('Select awarded quotation…')}</option>
                  {selectedQuotes.map(({ rfq, quote }: any) => (
                    <option key={quote.id} value={quote.id}>
                      {rfq.number} · {quote.vendor.displayName} ·{' '}
                      {formatCurrency(quote.totalCents)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="pf-btn pf-btn-primary shrink-0"
                disabled={!createQuoteId || create.isPending}
                onClick={() => create.mutate()}
              >
                <ShoppingCartIcon size={14} />
                <span>
                  {create.isPending ? tr('Creating…') : tr('Create PO')}
                </span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {allErrors.map((error, index) => (
        <div key={`${error.message}-${index}`} className="mb-4">
          <ErrorNotice message={error.message} />
        </div>
      ))}

      {/* Order Register Table */}
      <section id="records" className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">{tr('Order register')}</h2>
            <p className="pf-card-subtitle">
              {tr('Select an order to view its deliveries.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="pf-select-inline"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={tr('Filter purchase orders by status')}
            >
              <option value="ALL">
                {tr('All statuses (')}
                {orders.data?.length ?? 0})
              </option>
              <option value="DRAFT">{tr('Draft')}</option>
              <option value="ISSUED">{tr('Issued')}</option>
              <option value="PARTIALLY_RECEIVED">
                {tr('Partially received')}
              </option>
              <option value="FULLY_RECEIVED">{tr('Fully received')}</option>
              <option value="CLOSED">{tr('Closed')}</option>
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
                placeholder={tr('Search PO, vendor, item…')}
                aria-label={tr('Search purchase orders')}
              />
            </label>
          </div>
        </div>

        {orders.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-12" />
            <div className="pf-skeleton h-12" />
            <div className="pf-skeleton h-12" />
          </div>
        ) : !filteredOrders.length ? (
          <div className="p-5">
            <EmptyNotice>
              {orders.data?.length
                ? tr('No purchase orders match the current filter.')
                : tr('No purchase orders have been created yet.')}
            </EmptyNotice>
          </div>
        ) : (
          <Table flat className="pf-records pf-records-orders">
            <thead>
              <tr>
                <Th>{tr('PO number')}</Th>
                <Th>{tr('Supplier')}</Th>
                <Th>{tr('Status')}</Th>
                <Th>{tr('Approver')}</Th>
                <Th className="text-right">{tr('Delivery')}</Th>
                <Th className="text-right">{tr('Total')}</Th>
                <Th className="text-right">{tr('Detail')}</Th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((po: any) => {
                const ordered = po.items.reduce(
                  (s: number, it: any) => s + Number(it.quantityOrdered),
                  0,
                );
                const received = po.items.reduce(
                  (s: number, it: any) => s + Number(it.quantityReceived),
                  0,
                );
                const isSelected = activePo?.id === po.id;
                return (
                  <tr
                    key={po.id}
                    tabIndex={0}
                    aria-selected={isSelected}
                    onClick={() => inspectRecord(po.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectRecord(po.id);
                      }
                    }}
                    className={`is-selectable ${isSelected ? 'is-selected' : ''}`}
                  >
                    <Td label={tr('Order')}>
                      <div className="pf-mono whitespace-nowrap text-sm font-semibold text-ink">
                        {po.number}
                      </div>
                      <div className="pf-num mt-0.5 whitespace-nowrap text-xs text-ink-tertiary">
                        {formatDate(po.createdAt, lang)}
                      </div>
                    </Td>
                    <Td label={tr('Supplier')} className="font-medium text-ink">
                      <SupplierName name={po.vendor.displayName} />
                    </Td>
                    <Td label={tr('Status')}>
                      <StatusBadge value={po.status} />
                    </Td>
                    <Td
                      label={tr('Approver')}
                      className="whitespace-nowrap text-ink-secondary"
                    >
                      {po.approvedBy?.name ?? tr('Pending')}
                    </Td>
                    <Td
                      label={tr('Delivery')}
                      className="pf-num whitespace-nowrap text-right text-ink-secondary"
                    >
                      {received} / {ordered} {tr('units')}{' '}
                      <span className="pf-quantity-track">
                        <span
                          style={{
                            width:
                              Math.min(100, (100 * received) / (ordered || 1)) +
                              '%',
                          }}
                        />
                      </span>
                    </Td>
                    <Td
                      label={tr('Total')}
                      className="pf-num whitespace-nowrap text-right font-semibold text-ink"
                    >
                      {formatCurrency(po.totalCents)}
                    </Td>
                    <Td label={tr('Detail')} className="text-right">
                      <Link
                        href={`/orders/${po.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="pf-link inline-flex items-center gap-0.5"
                      >
                        <span>{tr('Open')}</span>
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

      {/* Selected Purchase Order Workbench */}
      {activePo ? (
        <section
          id="record-detail"
          tabIndex={-1}
          className="pf-panel pf-record-detail mt-5 overflow-hidden"
        >
          <a className="pf-record-back pf-link" href="#records">
            {tr('↑ Back to orders')}
          </a>
          <div className="flex flex-col gap-4 border-b border-line-subtle px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pf-mono text-xs font-semibold text-ink-tertiary">
                  {activePo.number}
                </span>
                <StatusBadge value={activePo.status} />
              </div>
              <h2 className="mt-1 truncate text-lg font-semibold tracking-[-0.02em] text-ink">
                {activePo.vendor.displayName}
              </h2>
              <p className="pf-num mt-0.5 text-sm text-ink-secondary">
                {tr('Created')} {formatDate(activePo.createdAt, lang)}{' '}
                {tr('· Total')}{' '}
                <strong className="text-ink">
                  {formatCurrency(activePo.totalCents)}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canApprove &&
              activePo.status === 'DRAFT' &&
              !activePo.approvedAt ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(activePo.id)}
                >
                  <CheckIcon size={14} />
                  <span>
                    {approve.isPending ? tr('Approving…') : tr('Approve PO')}
                  </span>
                </button>
              ) : null}

              {canIssue &&
              activePo.status === 'DRAFT' &&
              activePo.approvedAt ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary"
                  disabled={issue.isPending}
                  onClick={() => issue.mutate(activePo.id)}
                >
                  <ShoppingCartIcon size={14} />
                  <span>
                    {issue.isPending ? tr('Issuing…') : tr('Issue PO')}
                  </span>
                </button>
              ) : null}

              <Link href={`/orders/${activePo.id}`} className="pf-btn">
                <span>{tr('Full PO detail')}</span>
                <ChevronRightIcon size={14} />
              </Link>
            </div>
          </div>

          {/* 3-Cell Control Metadata */}
          <div className="grid border-b border-line-subtle bg-subtle sm:grid-cols-3">
            <div className="border-b border-line-subtle px-5 py-3.5 sm:border-b-0 sm:border-r">
              <div className="pf-label">{tr('Approval')}</div>
              <div className="mt-1 text-sm font-semibold text-ink">
                {activePo.approvedBy?.name ?? tr('Pending approval')}
              </div>
              {activePo.approvedAt ? (
                <div className="pf-num mt-0.5 text-xs text-ink-tertiary">
                  {formatDateTime(activePo.approvedAt, lang)}
                </div>
              ) : null}
            </div>

            <div className="border-b border-line-subtle px-5 py-3.5 sm:border-b-0 sm:border-r">
              <div className="pf-label">{tr('Delivery balance')}</div>
              <div className="pf-num mt-1 text-sm font-semibold text-ink">
                {activeOutstanding} {tr('units outstanding')}
              </div>
              <div className="mt-0.5 text-xs text-ink-tertiary">
                {tr('Across')} {activePo.items.length} {tr('ordered line(s)')}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="pf-label">{tr('Issued')}</div>
              <div className="pf-num mt-1 text-sm font-semibold text-ink">
                {formatDateTime(activePo.issuedAt, lang)}
              </div>
              <div className="mt-0.5 text-xs text-ink-tertiary">
                {activePo.status === 'DRAFT' && !activePo.approvedAt
                  ? tr('Awaiting approval before issue')
                  : activePo.status === 'DRAFT'
                    ? tr('Approved · Ready to issue')
                    : activeOutstanding > 0
                      ? tr('Open for goods receipt')
                      : tr('All ordered units received')}
              </div>
            </div>
          </div>

          {/* Line Items */}
          <Table
            flat
            className="pf-records pf-records-lines border-b border-line-subtle"
          >
            <thead>
              <tr>
                <Th>{tr('Item')}</Th>
                <Th className="text-right">{tr('Ordered')}</Th>
                <Th className="text-right">{tr('Received')}</Th>
                <Th className="text-right">{tr('Unit price')}</Th>
                <Th className="text-right">{tr('Open qty')}</Th>
              </tr>
            </thead>
            <tbody>
              {activePo.items.map((item: any) => (
                <tr key={item.id}>
                  <Td label={tr('Item')}>
                    <div className="font-semibold text-ink">
                      {item.description}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-tertiary">
                      {item.unit}
                    </div>
                  </Td>
                  <Td label={tr('Ordered')} className="pf-num text-right">
                    {Number(item.quantityOrdered)}
                  </Td>
                  <Td label={tr('Received')} className="pf-num text-right">
                    {Number(item.quantityReceived)}
                  </Td>
                  <Td
                    label={tr('Unit price')}
                    className="pf-num whitespace-nowrap text-right"
                  >
                    {formatCurrency(item.unitPriceCents)}
                  </Td>
                  <Td
                    label={tr('Open qty')}
                    className="pf-num text-right font-semibold text-ink"
                  >
                    {Math.max(
                      0,
                      Number(item.quantityOrdered) -
                        Number(item.quantityReceived),
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>

          <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div>
              {canReceive &&
              (activePo.status === 'ISSUED' ||
                activePo.status === 'PARTIALLY_RECEIVED') &&
              activeOutstanding > 0 ? (
                <div>
                  <h3 className="pf-card-title">
                    {tr('Record goods receipt')}
                  </h3>
                  <p className="pf-card-subtitle">
                    {tr(
                      'Log verified physical deliveries. Partial receipts are supported.',
                    )}
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="pf-field">
                      <span>{tr('Receipt number (optional)')}</span>
                      <input
                        className="pf-input pf-mono"
                        value={activeReceiptReady ? receiptNumber : ''}
                        onChange={(e) => {
                          if (receiptPoId !== activePo.id) {
                            setReceiptPoId(activePo.id);
                            setReceiptItems({});
                            setReceiptNote('');
                          }
                          setReceiptNumber(e.target.value);
                        }}
                        placeholder="GRN-2026-..."
                      />
                    </label>
                    <label className="pf-field">
                      <span>{tr('Receiving note (optional)')}</span>
                      <input
                        className="pf-input"
                        value={activeReceiptReady ? receiptNote : ''}
                        onChange={(e) => {
                          if (receiptPoId !== activePo.id) {
                            setReceiptPoId(activePo.id);
                            setReceiptItems({});
                            setReceiptNumber('');
                          }
                          setReceiptNote(e.target.value);
                        }}
                        placeholder={tr('Warehouse verification note')}
                      />
                    </label>
                  </div>

                  <div className="mt-3 divide-y divide-line-subtle border-y border-line-subtle">
                    {activePo.items
                      .filter(
                        (item: any) =>
                          Number(item.quantityOrdered) >
                          Number(item.quantityReceived),
                      )
                      .map((item: any) => {
                        const remaining =
                          Number(item.quantityOrdered) -
                          Number(item.quantityReceived);
                        return (
                          <label
                            key={item.id}
                            className="grid gap-2 py-2.5 sm:grid-cols-[1fr_140px] sm:items-center"
                          >
                            <span>
                              <span className="block text-sm font-semibold text-ink">
                                {item.description}
                              </span>
                              <span className="pf-num mt-0.5 block text-xs text-ink-tertiary">
                                {tr('Remaining')} {remaining} {item.unit}
                              </span>
                            </span>
                            <input
                              className="pf-input pf-num text-right"
                              type="number"
                              min="0"
                              max={remaining}
                              step="0.0001"
                              value={
                                activeReceiptReady
                                  ? (receiptItems[item.id] ?? '')
                                  : ''
                              }
                              onChange={(e) => {
                                if (receiptPoId !== activePo.id) {
                                  setReceiptPoId(activePo.id);
                                  setReceiptNumber('');
                                  setReceiptNote('');
                                  setReceiptItems({
                                    [item.id]: e.target.value,
                                  });
                                } else {
                                  setReceiptItems((current) => ({
                                    ...current,
                                    [item.id]: e.target.value,
                                  }));
                                }
                              }}
                              placeholder={tr('Qty received')}
                            />
                          </label>
                        );
                      })}
                  </div>

                  <button
                    type="button"
                    className="pf-btn pf-btn-primary mt-3"
                    disabled={
                      receiptPoId !== activePo.id ||
                      receipt.isPending ||
                      !Object.values(receiptItems).some((v) => Number(v) > 0)
                    }
                    onClick={() => receipt.mutate(activePo.id)}
                  >
                    <ReceiptIcon size={14} />
                    <span>
                      {receipt.isPending
                        ? tr('Recording…')
                        : tr('Record receipt')}
                    </span>
                  </button>

                  {receipt.error && receiptPoId === activePo.id ? (
                    <div className="mt-3">
                      <ErrorNotice message={receipt.error.message} />
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="pf-panel-soft p-4">
                  <div className="pf-label">{tr('Fulfillment status')}</div>
                  <p className="mt-1.5 text-sm text-ink-secondary">
                    {activePo.status === 'DRAFT' && !activePo.approvedAt
                      ? tr(
                          'Manager, Finance, or Administrator approval is required before this PO can be issued to the supplier.',
                        )
                      : activePo.status === 'DRAFT'
                        ? tr(
                            'This PO is approved and ready for Procurement to issue.',
                          )
                        : activeOutstanding === 0
                          ? tr(
                              'All ordered quantities have been verified via goods receipts.',
                            )
                          : tr(
                              'Goods receipt capture is restricted to Procurement and Administrator roles.',
                            )}
                  </p>
                </div>
              )}
            </div>

            <AttachmentPanel
              entityType="PurchaseOrder"
              entityId={activePo.id}
              canUpload={canIssue || user?.role === 'FINANCE'}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
