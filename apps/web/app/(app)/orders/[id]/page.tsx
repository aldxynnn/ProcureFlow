'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../../lib/auth';
import { api } from '../../../../lib/api';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
} from '../../../../lib/format';
import { PageHeader } from '../../../../components/page-header';
import { StatusBadge } from '../../../../components/badge';
import { Table, Th, Td } from '../../../../components/table';
import { ErrorNotice } from '../../../../components/notice';
import { AttachmentPanel } from '../../../../components/attachment-panel';
import {
  ChevronRightIcon,
  ShoppingCartIcon,
} from '../../../../components/icons';

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['order', params.id],
    queryFn: () => api.order(params.id),
    enabled: Boolean(params.id),
  });

  if (q.isLoading) {
    return (
      <div className="pf-loading-screen">
        <div className="pf-spinner" />
        <span>Loading purchase order…</span>
      </div>
    );
  }

  if (q.error) {
    return (
      <div className="max-w-[960px]">
        <ErrorNotice message={q.error.message} />
      </div>
    );
  }

  const po = q.data;
  if (!po) {
    return (
      <div className="max-w-[960px]">
        <ErrorNotice message="Purchase order not found." />
      </div>
    );
  }

  return (
    <div className="max-w-[1260px]">
      <PageHeader
        eyebrow="Purchase orders · Detail"
        title={po.number}
        description={`${po.vendor.displayName} · ${formatCurrency(po.totalCents)} · created ${formatDate(po.createdAt)}`}
        meta={<StatusBadge value={po.status} />}
        action={
          <Link href="/orders" className="pf-btn">
            Back to orders
          </Link>
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_380px]">
        <section className="pf-panel min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
            <div>
              <div className="pf-card-title">Ordered line items</div>
              <div className="pf-card-subtitle">{po.vendor.displayName}</div>
            </div>
            <ShoppingCartIcon size={16} className="text-ink-tertiary" />
          </div>

          <Table flat>
            <thead>
              <tr>
                <Th>Description</Th>
                <Th className="text-right">Ordered</Th>
                <Th className="text-right">Received</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Line total</Th>
              </tr>
            </thead>
            <tbody>
              {po.items.map((item: any) => (
                <tr key={item.id}>
                  <Td>
                    <div className="font-semibold text-ink">
                      {item.description}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-tertiary">
                      {item.unit}
                    </div>
                  </Td>
                  <Td className="pf-num text-right">
                    {Number(item.quantityOrdered)}
                  </Td>
                  <Td className="pf-num text-right">
                    {Number(item.quantityReceived)}
                  </Td>
                  <Td className="pf-num whitespace-nowrap text-right">
                    {formatCurrency(item.unitPriceCents)}
                  </Td>
                  <Td className="pf-num whitespace-nowrap text-right font-semibold text-ink">
                    {formatCurrency(
                      Math.round(
                        Number(item.quantityOrdered) *
                          Number(item.unitPriceCents),
                      ),
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>

        <aside className="min-w-0 space-y-5">
          <section className="pf-panel p-5">
            <h2 className="pf-card-title">Control timeline</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-ink-tertiary">Created</span>
                <strong className="pf-num text-ink">
                  {formatDateTime(po.createdAt)}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-tertiary">Approved</span>
                <strong className="pf-num text-right text-ink">
                  {po.approvedBy?.name
                    ? `${po.approvedBy.name} · ${formatDateTime(po.approvedAt)}`
                    : 'Pending'}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-tertiary">Issued</span>
                <strong className="pf-num text-ink">
                  {formatDateTime(po.issuedAt)}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-tertiary">Closed</span>
                <strong className="pf-num text-ink">
                  {formatDateTime(po.closedAt)}
                </strong>
              </div>
            </div>
          </section>

          <AttachmentPanel
            entityType="PurchaseOrder"
            entityId={po.id}
            canUpload={
              user?.role === 'PROCUREMENT' ||
              user?.role === 'FINANCE' ||
              user?.role === 'ADMIN'
            }
          />

          <section className="pf-panel-soft p-4">
            <div className="pf-label">Commercial source</div>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Generated from the awarded supplier quotation in the sourcing
              workbench.
            </p>
            {po.sourceQuote?.rfq?.purchaseRequest?.id &&
            user?.role !== 'FINANCE' ? (
              <Link
                href={`/requests/${po.sourceQuote.rfq.purchaseRequest.id}`}
                className="pf-link mt-2.5 inline-flex items-center gap-1"
              >
                <span>Open purchase request</span>
                <ChevronRightIcon size={14} />
              </Link>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
