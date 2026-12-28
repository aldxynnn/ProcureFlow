'use client';
import { flagText } from '../lib/audit-display';

import { SupplierMark } from './supplier-name';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatCurrency as money } from '../lib/format';
import { Ribbons } from './ribbons';
import { ChevronRightIcon } from './icons';
import { useLanguage } from './language';

interface Invoice {
  invoiceId: string;
  invoiceNumber: string;
  invoiceStatus: string;
  totalCents: number;
  taxCents: number;
  vendor: { displayName: string };
  purchaseOrder: { number: string; totalCents: number };
  goodsReceipts: { receiptNumber: string }[];
  audit: {
    preventedOverbillingCents: number;
    fairPayableTotalCents: number;
    matchStatus: string;
    decisionAction: string | null;
    anomalies: { code: string; title: string; detail: string }[];
    lineMatrix: {
      description: string;
      orderedQty: number;
      receivedQty: number;
      previouslyInvoicedQty: number;
      invoicedQty: number;
      poUnitPriceCents: number;
      invoiceUnitPriceCents: number;
      grnLineSubtotalCents: number;
      unitPriceVariancePct: number;
    }[];
  };
}
function Vendor({ row }: { row: Invoice }) {
  const name = row.vendor.displayName;
  return (
    <span className="s-flex s-person">
      <SupplierMark name={name} />
      <span>
        <span className="s-company">{name}</span>
        <span className="s-sub">{row.invoiceNumber}</span>
      </span>
    </span>
  );
}

function group(row: Invoice) {
  if (row.invoiceStatus === 'REJECTED') return 'closed';
  if (
    row.invoiceStatus === 'APPROVED' ||
    row.audit.decisionAction === 'APPROVED'
  )
    return row.audit.matchStatus === 'MATCHED' ? 'matched' : 'closed';
  if (
    row.invoiceStatus === 'MATCHING' ||
    row.audit.decisionAction === 'HELD_FOR_REVIEW' ||
    row.audit.decisionAction === 'DISPUTED'
  )
    return 'held';
  if (row.audit.matchStatus === 'MATCHED') return 'matched';
  return 'review';
}
type Translate = ReturnType<typeof useLanguage>['t'];
function reason(row: Invoice, t: Translate) {
  const { decisionAction, anomalies, lineMatrix } = row.audit;
  if (row.invoiceStatus === 'REJECTED') return t('Rejected', 'Ditolak');
  if (decisionAction === 'DISPUTED') return t('Disputed', 'Disengketakan');
  if (row.invoiceStatus === 'APPROVED' || decisionAction === 'APPROVED')
    return t('Approved', 'Disetujui');
  if (group(row) === 'matched') return t('Matched', 'Sesuai');
  if (anomalies.some((a) => a.code.includes('DUPLICATE')))
    return t('Possible duplicate', 'Potensi duplikat');
  const qty = lineMatrix.some(
    (line) => line.invoicedQty + line.previouslyInvoicedQty > line.receivedQty,
  );
  const price = lineMatrix.some(
    (line) => line.invoiceUnitPriceCents > line.poUnitPriceCents,
  );
  if (qty && price) return t('Quantity & price', 'Jumlah & harga');
  if (qty) return t('Quantity difference', 'Selisih jumlah');
  if (price) return t('Price difference', 'Selisih harga');
  if (anomalies.some((a) => /vendor|split|tax|bank/i.test(a.code)))
    return t('Supplier checks', 'Cek pemasok');
  return t('Review required', 'Perlu diperiksa');
}
const amount = (row: Invoice) => row.audit.preventedOverbillingCents;
const size = 6;

export function InvoiceReview() {
  const { t, lang } = useLanguage();
  const params = useSearchParams();
  const selectedId = params.get('review');
  const [tab, setTab] = useState<ReturnType<typeof group>>('review');
  const [page, setPage] = useState(0);
  const [success, setSuccess] = useState('');
  const frame = useRef<HTMLElement>(null);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['match-audits'],
    queryFn: api.matchAudits,
  });
  const hold = useMutation({
    mutationFn: (row: Invoice) =>
      api.executeMatchAction(row.invoiceId, {
        action: 'HOLD',
        note: t(
          'Invoice placed on hold from the dashboard for further review.',
          'Tagihan ditahan melalui dasbor untuk pemeriksaan lebih lanjut.',
        ),
      }),
    onSuccess: async (_, row) => {
      await Promise.all(
        [
          'match-audits',
          'match-audit-detail',
          'invoices',
          'orders',
          'budgets',
          'dashboard',
          'audit',
        ].map((key) => qc.invalidateQueries({ queryKey: [key] })),
      );
      if (
        new URLSearchParams(window.location.search).get('review') === selectedId
      ) {
        select(undefined, true);
        setSuccess(row.invoiceNumber);
      }
    },
  });
  function select(row?: Invoice, replace = false) {
    const url = new URL(window.location.href);
    if (row) url.searchParams.set('review', row.invoiceId);
    else url.searchParams.delete('review');
    if (replace || selectedId) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
    setSuccess('');
    hold.reset();
    requestAnimationFrame(() => frame.current?.focus({ preventScroll: true }));
    if ((frame.current?.getBoundingClientRect().top ?? 0) < 50)
      frame.current?.scrollIntoView({ block: 'start' });
  }
  if (query.isPending) return <div className="pf-skeleton h-80" />;
  if (query.isError)
    return (
      <div className="pf-panel p-5">
        {t('Could not load invoices.', 'Tagihan gagal dimuat.')}{' '}
        <button className="pf-link" onClick={() => query.refetch()}>
          {t('Retry', 'Coba lagi')}
        </button>
      </div>
    );
  const rows: Invoice[] = query.data.items;
  const review = rows
    .filter((r) => group(r) === 'review')
    .sort((a, b) => amount(b) - amount(a));
  const held = rows.filter((r) => group(r) === 'held');
  const matched = rows.filter((r) => group(r) === 'matched');
  const closed = rows.filter((r) => group(r) === 'closed');
  const groups = { review, held, matched, closed };
  const labels = {
    review: t('Needs review', 'Periksa'),
    held: t('On hold', 'Ditahan'),
    matched: t('Matched', 'Sesuai'),
    closed: t('Closed', 'Selesai'),
  };
  const visible = groups[tab];
  const start = Math.min(
    page * size,
    Math.max(0, Math.ceil(visible.length / size) - 1) * size,
  );
  const risk = [...review, ...held].reduce((n, r) => n + amount(r), 0);
  const spend = rows.reduce((n, r) => n + r.totalCents, 0);
  const selected = rows.find(
    (row) =>
      row.invoiceId === selectedId ||
      (selectedId === '4103' && row.invoiceNumber.endsWith('-4103')),
  );
  const index = selected ? review.indexOf(selected) : -1;
  const next = review[index + 1] ?? (review.length > 1 ? review[0] : undefined);
  const cleared = tab === 'matched' || tab === 'closed';
  return (
    <section
      lang={lang}
      className="pf-panel pf-review"
      tabIndex={-1}
      ref={frame}
      aria-label={t('Invoice review', 'Pemeriksaan tagihan')}
    >
      {selected ? (
        <ReviewDetail
          key={selected.invoiceId}
          row={selected}
          busy={hold.isPending}
          error={hold.error?.message}
          onBack={() => select()}
          onNext={next ? () => select(next) : undefined}
          onHold={() => hold.mutate(selected)}
        />
      ) : (
        <>
          <div className="s-hero">
            <Ribbons compact />
            <h2>{t('Potential overbilling', 'Potensi kelebihan tagihan')}</h2>
            <div className="s-sum">{money(risk)}</div>
            <p>
              {rows.length}{' '}
              {t(
                rows.length === 1 ? 'invoice reviewed' : 'invoices reviewed',
                'tagihan diperiksa',
              )}{' '}
              · {money(spend)} {t('billed', 'ditagihkan')}
            </p>
          </div>
          <div className="s-body">
            {success && (
              <div role="status" className="s-success">
                {success} {t('is on hold.', 'telah ditahan.')}{' '}
                <button
                  onClick={() => {
                    setTab('held');
                    setPage(0);
                    setSuccess('');
                  }}
                >
                  {t('View holds', 'Lihat')}
                </button>
              </div>
            )}
            <div className="s-switch s-flex">
              {(['review', 'held', 'matched', 'closed'] as const)
                .filter((id) => id !== 'closed' || closed.length)
                .map((id) => (
                  <button
                    key={id}
                    aria-pressed={tab === id}
                    onClick={() => {
                      setTab(id);
                      setPage(0);
                      setSuccess('');
                    }}
                  >
                    {labels[id]} <small>{groups[id].length}</small>
                  </button>
                ))}
            </div>
            {visible.length ? (
              <>
                <div className={'s-columns' + (cleared ? ' s-cleared' : '')}>
                  <span>{t('Supplier', 'Pemasok')}</span>
                  <span>
                    {cleared
                      ? t('Status', 'Status')
                      : t('Review reason', 'Alasan')}
                  </span>
                  <span>{t('Invoice total', 'Nilai tagihan')}</span>
                  <span>{t('Difference', 'Selisih')}</span>
                </div>
                {visible.slice(start, start + size).map((r) => (
                  <button
                    className="s-vendor"
                    key={r.invoiceId}
                    onClick={() => select(r)}
                  >
                    <Vendor row={r} />
                    <span className="s-reason">{reason(r, t)}</span>
                    <span className="s-amount">{money(r.totalCents)}</span>
                    <span
                      className={
                        's-amount' + (amount(r) > 0 ? ' s-variance' : '')
                      }
                    >
                      {amount(r) > 0 ? money(amount(r)) : '—'}
                    </span>
                    <span
                      className={
                        's-amount s-small-amount' +
                        (amount(r) > 0 && !cleared ? ' s-variance' : '')
                      }
                    >
                      {cleared
                        ? money(r.totalCents)
                        : amount(r) > 0
                          ? money(amount(r))
                          : '—'}
                    </span>
                    <ChevronRightIcon size={16} className="s-i" />
                  </button>
                ))}
                {visible.length > size && (
                  <div className="s-flex justify-between pt-4">
                    <button
                      className="pf-btn"
                      disabled={!start}
                      onClick={() => setPage(start / size - 1)}
                    >
                      {t('Previous', 'Sebelumnya')}
                    </button>
                    {start + 1}–{Math.min(start + size, visible.length)} /{' '}
                    {visible.length}
                    <button
                      className="pf-btn"
                      disabled={start + size >= visible.length}
                      onClick={() => setPage(start / size + 1)}
                    >
                      {t('Next', 'Berikutnya')}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="s-empty">
                {rows.length
                  ? t('No invoices in this view', 'Tidak ada tagihan di sini')
                  : t('No invoices yet', 'Belum ada tagihan')}
                <p>
                  {rows.length
                    ? t(
                        'Try another tab to see other invoices.',
                        'Pilih tab lain untuk melihat tagihan lainnya.',
                      )
                    : t(
                        'New invoices will appear here for review.',
                        'Tagihan baru akan muncul di sini.',
                      )}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
function ReviewDetail({
  row,
  busy,
  error,
  onHold,
  onBack,
  onNext,
}: {
  row: Invoice;
  busy: boolean;
  error?: string;
  onBack: () => void;
  onHold: () => void;
  onNext?: () => void;
}) {
  const { t, lang } = useLanguage();
  const [confirm, setConfirm] = useState(false);
  const [show, setShow] = useState(false);
  const { audit, purchaseOrder: po, goodsReceipts: receipts } = row;
  const line = audit.lineMatrix.length === 1 ? audit.lineMatrix[0] : null;
  const count = line?.invoicedQty ?? 0;
  const received = line
    ? Math.max(0, line.receivedQty - line.previouslyInvoicedQty)
    : 0;
  const shortage = count - received;
  const delta = amount(row);
  const proof = [
    [
      t('Purchase order', 'Pesanan'),
      po.number,
      money(po.totalCents),
      line && line.orderedQty + ' × ' + money(line.poUnitPriceCents),
    ],
    [
      t('Goods received', 'Barang diterima'),
      receipts.map((r) => r.receiptNumber).join(', ') ||
        t('No receipt', 'Belum diterima'),
      money(audit.lineMatrix.reduce((n, l) => n + l.grnLineSubtotalCents, 0)),
      line && line.receivedQty + ' × ' + money(line.poUnitPriceCents),
    ],
    [
      t('Supplier invoice', 'Tagihan pemasok'),
      row.invoiceNumber,
      money(row.totalCents),
      line && count + ' × ' + money(line.invoiceUnitPriceCents),
    ],
  ];
  return (
    <div className="s-focus s-body">
      <div className="s-flex s-backline">
        <button disabled={busy} onClick={onBack}>
          <ChevronRightIcon size={16} className="rotate-180" />
          {t('All invoices', 'Semua tagihan')}
        </button>
        {onNext && (
          <button disabled={busy} onClick={onNext}>
            {t('Next review', 'Berikutnya')}
            <ChevronRightIcon size={16} />
          </button>
        )}
      </div>
      <Vendor row={row} />
      <div className="s-focus-main">
        <div className="s-proof">
          <h3>{t('Document comparison', 'Perbandingan dokumen')}</h3>
          {proof.map(([label, id, total, calculation]) => (
            <div className="s-flex s-evidence" key={label}>
              <span>
                <strong>{label}</strong>
                <span className="s-sub">{id}</span>
              </span>
              <span>
                <strong>{total}</strong>
                <span className="s-sub">{calculation}</span>
              </span>
            </div>
          ))}
          <div className="s-note">
            {line?.description}{' '}
            {row.taxCents > 0 &&
              t(
                'Invoice includes tax. Receipt value excludes tax.',
                'Nilai tagihan termasuk pajak. Nilai penerimaan sebelum pajak.',
              )}
          </div>
        </div>
        <div className="s-outcome">
          {confirm ? (
            <div role="group" aria-live="polite">
              <h3>{t('Hold this invoice?', 'Tahan tagihan ini?')}</h3>
              <p>
                {t(
                  'Place the full invoice on hold for review.',
                  'Tahan seluruh nilai tagihan untuk diperiksa.',
                )}
              </p>
              <strong>
                {row.invoiceNumber} · {money(row.totalCents)}
              </strong>
              <p>
                {t(
                  'Your decision will be recorded in the audit trail.',
                  'Keputusan ini akan dicatat di riwayat audit.',
                )}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="s-row-action">
                <button
                  className="pf-btn pf-btn-primary"
                  disabled={busy}
                  onClick={onHold}
                >
                  {busy
                    ? t('Saving…', 'Menyimpan…')
                    : t('Confirm hold', 'Ya, tahan')}
                </button>
                <button
                  className="pf-btn"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                >
                  {t('Cancel', 'Batal')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <h3 className="s-review-title">
                {delta
                  ? t('Potential overbilling', 'Potensi kelebihan tagihan')
                  : t('Review status', 'Status pemeriksaan')}
              </h3>
              <div className="s-delta">
                {delta ? money(delta) : reason(row, t)}
              </div>
              {line && shortage > 0 && count > 0 && (
                <>
                  <div className="s-meter" aria-hidden="true">
                    {Number.isInteger(count) &&
                    Number.isInteger(received) &&
                    count <= 36 ? (
                      Array.from({ length: count }, (_, i) => (
                        <i key={i} className={i >= received ? 's-gap' : ''} />
                      ))
                    ) : (
                      <>
                        <i style={{ flex: received }} />
                        <i className="s-gap" style={{ flex: shortage }} />
                      </>
                    )}
                  </div>
                  <div className="s-caption">
                    <span>
                      {received} {t('available', 'tersedia')}
                    </span>
                    <span>
                      {shortage} {t('uncovered', 'belum tercakup')}
                    </span>
                  </div>
                </>
              )}
              <p>
                {line && shortage > 0 && !line.previouslyInvoicedQty
                  ? t(
                      `Only ${received} of ${count} billed units were received.`,
                      `Dari ${count} unit yang ditagih, baru ${received} yang diterima.`,
                    )
                  : audit.anomalies[0] &&
                    flagText(audit.anomalies[0], lang).title}{' '}
                {line &&
                  line.unitPriceVariancePct > 0 &&
                  shortage > 0 &&
                  t(
                    `The unit price is ${line.unitPriceVariancePct}% above the order.`,
                    `Harga per unit ${line.unitPriceVariancePct}% di atas pesanan.`,
                  )}
              </p>
              {delta > 0 && (
                <>
                  <button
                    className="s-more"
                    aria-expanded={show}
                    onClick={() => setShow(!show)}
                  >
                    <ChevronRightIcon size={14} />
                    {t('See calculation', 'Lihat perhitungan')}
                  </button>
                  {show && (
                    <div className="s-math">
                      {t('Billed', 'Ditagihkan')} {money(row.totalCents)} ·{' '}
                      {t('Expected payable', 'Estimasi terutang')}{' '}
                      {money(audit.fairPayableTotalCents)}
                      <br />
                      {t('Estimated difference', 'Estimasi selisih')}{' '}
                      {money(delta)}
                    </div>
                  )}
                </>
              )}
              <div className="s-row-action">
                {group(row) === 'review' && (
                  <button
                    className="pf-btn pf-btn-obsidian"
                    onClick={() => setConfirm(true)}
                  >
                    {t('Hold invoice', 'Tahan tagihan')}
                  </button>
                )}
                <Link
                  className="pf-link"
                  href={
                    '/three-way-match?invoice=' +
                    encodeURIComponent(row.invoiceId)
                  }
                >
                  {t('Full audit', 'Audit lengkap')} ↗
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
