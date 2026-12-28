import { formatCurrency } from './format';
import { indonesian } from './indonesian';

type Flag = { code: string; title: string; detail?: string };
const alerts: Record<string, [string, string]> = {
  GRN_EXCEEDS_PO: [
    'Jumlah diterima melebihi pesanan',
    'Periksa kembali jumlah pada bukti penerimaan dan pesanan.',
  ],
  UNMAPPED_PO_LINE: [
    'Item tidak terhubung ke pesanan',
    'Item tagihan belum memiliki acuan pada pesanan yang disetujui.',
  ],
  QTY_EXCEEDS_GRN: [
    'Jumlah ditagih melebihi penerimaan',
    'Jumlah yang telah ditagih melebihi jumlah barang terverifikasi.',
  ],
  QTY_EXCEEDS_PO: [
    'Jumlah ditagih melebihi pesanan',
    'Jumlah pada tagihan saat ini dan sebelumnya melebihi pesanan.',
  ],
  UNIT_PRICE_CRITICAL: [
    'Kenaikan harga melewati batas kritis',
    'Harga satuan melebihi batas toleransi kritis.',
  ],
  UNIT_PRICE_WARNING: [
    'Harga satuan melebihi pesanan',
    'Selisih harga satuan mencapai batas peringatan.',
  ],
  UNIT_PRICE_MINOR: [
    'Selisih kecil pada harga satuan',
    'Perbedaan harga masih di bawah batas toleransi.',
  ],
  SUBTOTAL_MATH_MISMATCH: [
    'Subtotal tidak sesuai',
    'Subtotal tagihan berbeda dari jumlah seluruh item.',
  ],
  TOTAL_MATH_MISMATCH: [
    'Total tagihan tidak sesuai',
    'Total tagihan berbeda dari subtotal ditambah pajak.',
  ],
  TAX_RATE_VARIANCE: [
    'Tarif pajak berbeda',
    'Tarif pada tagihan lebih tinggi daripada tarif pesanan.',
  ],
  DUPLICATE_INVOICE_NUMBER: [
    'Nomor tagihan serupa',
    'Nomor ini menyerupai tagihan aktif lain. Periksa kemungkinan pembayaran ganda.',
  ],
  DUPLICATE_AMOUNT_WINDOW: [
    'Nilai tagihan identik',
    'Pemasok telah mengajukan tagihan dengan nilai sama dalam periode pemeriksaan.',
  ],
  SPLIT_PO_THRESHOLD_EVASION: [
    'Indikasi pemecahan pesanan',
    'Beberapa pesanan kepada pemasok yang sama secara gabungan melewati batas persetujuan.',
  ],
  VENDOR_INACTIVE: [
    'Pemasok tidak aktif',
    'Pembayaran diblokir karena status pemasok tidak aktif.',
  ],
  VENDOR_BANK_UNVERIFIED: [
    'Rekening pemasok belum diverifikasi',
    'Konfirmasikan rekening penerima kepada tim keuangan sebelum membayar.',
  ],
  VENDOR_TAX_ID_MISSING: [
    'NPWP belum tersedia',
    'Nilai tagihan melewati batas pemeriksaan pajak dan NPWP pemasok belum diverifikasi.',
  ],
  SOD_SELF_APPROVAL: [
    'Pembuat dan penyetuju sama',
    'Pesanan dibuat dan disetujui oleh pengguna yang sama.',
  ],
  PO_MISSING_APPROVAL: [
    'Persetujuan belum tercatat',
    'Pesanan diterbitkan tanpa catatan persetujuan.',
  ],
  INVOICE_PREDATES_PO: [
    'Tagihan mendahului pesanan',
    'Tanggal tagihan lebih awal dari tanggal penerbitan pesanan.',
  ],
  WEEKEND_RUSH_EXECUTION: [
    'Pesanan akhir pekan',
    'Pesanan bernilai signifikan diterbitkan di luar hari kerja (UTC).',
  ],
};
export function flagText(flag: Flag, lang: 'en' | 'id') {
  const entry = alerts[flag.code];
  if (lang !== 'id' || !entry) return flag;
  const ref =
    flag.title.match(/"(.+)"$/)?.[1] ??
    flag.title.match(/collision \((.+)\)$/)?.[1];
  const pct = flag.title.match(/(\d+(?:\.\d+)?)%/)?.[1];
  const title = [entry[0], pct ? pct.replace('.', ',') + '%' : '', ref]
    .filter(Boolean)
    .join(' · ');
  const source = flag.detail ?? '';
  // Preserve numeric evidence, document references and the original supplier-entered item name.
  const detail = source
    .replace(
      /^Invoice bills (.+?), whereas GRN verified only (.+?) of (.+?) received \(\+(.+?) unreceived over-billing\)\.$/,
      'Ditagihkan $1. Bukti penerimaan mencatat $2 dari $3. Selisih $4.',
    )
    .replace(/\(\+(.+?) previously billed\)/, '(+$1 ditagih sebelumnya)')
    .replace(
      /^Cumulative invoiced quantity \((.+?)\) exceeds contracted PO quantity \((.+?)\) by \+(.+?)\.$/,
      'Total ditagihkan $1, pesanan $2. Kelebihan $3.',
    )
    .replace(
      /^Invoice "(.+)" matches normalized stem of active invoice "(.+)" from (.+) \((.+)\)\. High risk of double disbursement\.$/,
      'Nomor $1 menyerupai tagihan aktif $2 dari $3 ($4). Ada risiko pembayaran ganda.',
    )
    .replace(
      /^Invoiced unit price \((.+?)\) exceeds contracted PO unit price \((.+?)\) by \+(.+?)%, breaching the (.+?)% critical tolerance threshold\.$/,
      'Harga tagihan $1 per unit, sedangkan harga pesanan $2. Selisih $3% melewati batas kritis $4%.',
    )
    .replace(
      /^Invoiced unit price \((.+?)\) is \+(.+?)% above PO price \((.+?)\), within warning tolerance \((.+?)\)\.$/,
      'Harga tagihan $1 per unit, naik $2% dari harga pesanan $3. Batas peringatan $4.',
    )
    .replace(
      /^Supplier billed (.+?) tax \((.+?)%\), exceeding the PO tax basis \((.+?)%\) by (.+?)\.$/,
      'Pajak tagihan $1 ($2%) lebih tinggi dari tarif pesanan ($3%). Selisih $4.',
    )
    .replace(
      /^(.+?) \((.+?)\) and sibling order\(s\) (.+?) to (.+?) were issued below the (.+?) single-PO limit within (.+?) days, totaling (.+?)\.$/,
      'Pesanan $1 ($2) dan $3 untuk $4 masing-masing di bawah batas $5. Dalam $6 hari totalnya mencapai $7.',
    )
    .replace(
      /^Invoice date \((.+?)\) is earlier than PO issue date \((.+?)\).*$/,
      'Tagihan tertanggal $1, sedangkan pesanan baru diterbitkan pada $2.',
    )
    .replace(
      /^(.+) has no verified Tax ID on file for an invoice exceeding the (.+?) tax withholding threshold\.$/,
      'NPWP $1 belum diverifikasi untuk tagihan di atas batas pemotongan pajak $2.',
    );
  return { title, detail: detail === source ? entry[1] : detail };
}
export function auditCopy(
  row: {
    invoiceNumber: string;
    totalCents: number;
    vendor: { displayName: string };
    purchaseOrder: { number: string };
    audit: {
      riskScore: number;
      preventedOverbillingCents: number;
      fairPayableTotalCents: number;
      anomalies: Flag[];
      recommendedAction: string;
      aiSummary: string;
      aiRootCause: string;
      aiDisputeDraft: string;
    };
  },
  lang: 'en' | 'id',
) {
  const a = row.audit;
  if (lang === 'en') return a;
  const flags = a.anomalies.map((f) => flagText(f, 'id').title);
  const vendor = row.vendor.displayName;
  const evidence = `Tagihan ${row.invoiceNumber} dari ${vendor} senilai ${formatCurrency(row.totalCents)} dibandingkan dengan pesanan ${row.purchaseOrder.number} dan bukti penerimaan barang.`;
  const amount =
    a.preventedOverbillingCents > 0
      ? `Potensi kelebihan tagihan ${formatCurrency(a.preventedOverbillingCents)}, dengan estimasi terutang ${formatCurrency(a.fairPayableTotalCents)}.`
      : 'Tidak ada kelebihan nilai tagihan yang terdeteksi.';
  const result = flags.length
    ? `Ada ${flags.length} temuan dengan skor risiko ${a.riskScore}/100.`
    : 'Semua pemeriksaan dalam batas toleransi.';
  const aiSummary = [evidence, result, amount].join(' ');
  const aiRootCause = [
    ...flags.map((f) => '• ' + f),
    'Rekomendasi · ' + (indonesian[a.recommendedAction] ?? a.recommendedAction),
  ].join('\n');
  const aiDisputeDraft = [
    `Perihal · Klarifikasi tagihan ${row.invoiceNumber} untuk ${row.purchaseOrder.number}`,
    `Yth. Tim ${vendor},`,
    `Kami telah memeriksa tagihan ${row.invoiceNumber} senilai ${formatCurrency(row.totalCents)} terhadap pesanan ${row.purchaseOrder.number} dan bukti penerimaan barang.`,
    flags.map((f) => '• ' + f).join('\n'),
    amount,
    'Mohon periksa kembali rincian tersebut dan kirimkan klarifikasi beserta dokumen pendukung atau revisi tagihan jika diperlukan.',
    'Terima kasih,\nTim Keuangan',
  ]
    .filter(Boolean)
    .join('\n\n');
  return { aiSummary, aiRootCause, aiDisputeDraft };
}

export function notificationText(text: string, lang: 'en' | 'id') {
  if (lang !== 'id' || !text) return text;
  if (indonesian[text]) return indonesian[text];
  return text
    .replace(' is waiting for your review.', ' menunggu tinjauanmu.')
    .replace(' is still waiting for approval.', ' masih menunggu persetujuan.')
    .replace(' needs review.', ' perlu ditinjau.')
    .replace(
      ' is approaching its response deadline.',
      ' mendekati batas waktu tanggapan.',
    )
    .replace(' was submitted by ', ' diajukan oleh ')
    .replace(' was approved.', ' disetujui.')
    .replace(' was rejected.', ' ditolak.')
    .replace(
      /^Purchase request (approved|rejected)$/i,
      (_, v: string) =>
        'Permintaan pembelian ' +
        (v.toLowerCase() === 'approved' ? 'disetujui' : 'ditolak'),
    )
    .replace('3-Way Match Dispute: ', 'Sanggahan tagihan · ')
    .replace(
      /^(.+) invoice (.+) flagged \(Risk (.+)\)\.$/,
      'Tagihan $2 dari $1 ditandai (risiko $3).',
    )
    .replace(
      ' in potential overbilling & duplicate exposure detected across active AP queue.',
      ' potensi kelebihan tagihan dan duplikasi pada antrean pembayaran.',
    )
    .replace(
      'Review AI 3-Way Match & Anomaly Audit workspace for 4 flagged supplier invoices.',
      'Tinjau 4 tagihan pemasok yang ditandai di halaman audit pencocokan.',
    );
}
