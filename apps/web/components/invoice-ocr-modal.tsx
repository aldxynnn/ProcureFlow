'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatCurrency, formatCurrencyWhole } from '../lib/format';
import { StatusBadge } from './badge';
import { ErrorNotice } from './notice';
import {
  AlertTriangleIcon,
  CheckIcon,
  FileTextIcon,
  SparklesAuditIcon,
  UploadIcon,
  XIcon,
} from './icons';

type EditableLine = {
  purchaseOrderItemId: string;
  description: string;
  unit: string;
  qty: string;
  unitPrice: string;
  confidence: number;
};

function ConfidencePill({ value }: { value: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, Number(value || 0))) * 100);
  const cls =
    pct >= 88
      ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
      : pct >= 70
        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
        : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#334155]';
  return (
    <span
      className={`pf-mono inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}
      title="Extraction confidence score"
    >
      {pct}%
    </span>
  );
}

export function InvoiceOcrModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (invoiceId: string, invoiceNumber: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [taxAmount, setTaxAmount] = useState('0');
  const [lines, setLines] = useState<EditableLine[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const hydrateFromResult = (data: any) => {
    setResult(data);
    setLocalError(null);
    const extracted = data.extracted;
    setInvoiceNumber(extracted?.invoiceNumber ?? '');
    setIssueDate(extracted?.issueDate ?? new Date().toISOString().slice(0, 10));
    setTaxAmount(String(Math.round(Number(extracted?.taxAmount ?? 0))));

    const matchedPoId =
      data.matchedPurchaseOrder?.id ??
      data.candidatePurchaseOrders?.[0]?.id ??
      '';
    setSelectedPoId(matchedPoId);

    const suggestedItems: any[] =
      data.matchPreview?.suggestedSavePayload?.items ?? [];
    if (suggestedItems.length) {
      setLines(
        suggestedItems.map((item, idx) => ({
          purchaseOrderItemId: item.purchaseOrderItemId,
          description: item.description,
          unit: item.unit || 'unit',
          qty: String(item.quantityInvoiced),
          unitPrice: String(Math.round(Number(item.unitPrice))),
          confidence: Number(extracted?.lineItems?.[idx]?.confidence ?? 0.9),
        })),
      );
      return;
    }

    const fallbackPo = (data.candidatePurchaseOrders ?? []).find(
      (p: any) => p.id === matchedPoId,
    );
    setLines(
      (extracted?.lineItems ?? []).map((item: any, idx: number) => ({
        purchaseOrderItemId:
          fallbackPo?.items?.[idx]?.id ?? fallbackPo?.items?.[0]?.id ?? '',
        description: item.description,
        unit: item.unit || 'unit',
        qty: String(item.qty),
        unitPrice: String(Math.round(Number(item.unitPrice))),
        confidence: Number(item.confidence ?? 0.85),
      })),
    );
  };

  const extractMutation = useMutation({
    mutationFn: (file: File) => api.extractInvoice(file),
    onSuccess: hydrateFromResult,
    onError: (err: Error) => setLocalError(err.message),
  });

  const sampleMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/samples/sample-anomaly-invoice.pdf');
      if (!response.ok) {
        throw new Error('Could not load bundled sample anomaly invoice PDF.');
      }
      const blob = await response.blob();
      const sampleFile = new File([blob], 'sample-anomaly-invoice.pdf', {
        type: 'application/pdf',
      });
      return api.extractInvoice(sampleFile);
    },
    onSuccess: hydrateFromResult,
    onError: (err: Error) => setLocalError(err.message),
  });

  const saveAndAudit = useMutation({
    mutationFn: async () => {
      const cleanNo = invoiceNumber.trim();
      if (!cleanNo) throw new Error('Invoice number is required.');
      if (!selectedPoId) throw new Error('Select a target purchase order.');
      const mapped = lines
        .filter((l) => l.purchaseOrderItemId && Number(l.qty) > 0)
        .map((l) => ({
          purchaseOrderItemId: l.purchaseOrderItemId,
          quantityInvoiced: Number(l.qty),
          unitPrice: Number(l.unitPrice || 0),
        }));
      if (!mapped.length) {
        throw new Error(
          'At least one mapped PO line item with quantity > 0 is required.',
        );
      }
      const created = await api.createInvoice({
        purchaseOrderId: selectedPoId,
        invoiceNumber: cleanNo,
        invoiceDate: issueDate,
        tax: Math.max(0, Number(taxAmount || 0)),
        items: mapped,
      });
      await api.runMatchAudit(created.id);
      return created;
    },
    onSuccess: (created) => {
      onSaved(created.id, created.invoiceNumber);
      resetAndClose();
    },
    onError: (err: Error) => setLocalError(err.message),
  });

  function resetAndClose() {
    setResult(null);
    setLocalError(null);
    setDragging(false);
    onClose();
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    const allowed = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
    ];
    if (!allowed.includes(file.type.toLowerCase())) {
      setLocalError('Unsupported format. Upload a PDF, PNG, or JPG invoice.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError('File exceeds the 5 MB maximum upload limit.');
      return;
    }
    extractMutation.mutate(file);
  }

  function handlePoChange(nextPoId: string) {
    setSelectedPoId(nextPoId);
    const po = (result?.candidatePurchaseOrders ?? []).find(
      (candidate: any) => candidate.id === nextPoId,
    );
    if (!po) return;
    setLines((prev) =>
      prev.map((line, idx) => ({
        ...line,
        purchaseOrderItemId: po.items?.[idx]?.id ?? po.items?.[0]?.id ?? '',
      })),
    );
  }

  if (!open) return null;

  const isExtracting = extractMutation.isPending || sampleMutation.isPending;
  const activePo = (result?.candidatePurchaseOrders ?? []).find(
    (p: any) => p.id === selectedPoId,
  );
  const previewEval = result?.matchPreview?.evaluation;
  const computedSubtotal = lines.reduce(
    (sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0),
    0,
  );
  const computedTotal =
    Math.round(computedSubtotal) + Math.round(Number(taxAmount || 0));

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#0F172A]/35 p-3 backdrop-blur-[3px] sm:p-5 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ocr-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-[840px] flex-col overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F6] px-5 py-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#2563EB]">
              Multimodal Invoice OCR
            </div>
            <h2
              id="ocr-modal-title"
              className="mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-[#0F172A]"
            >
              Upload Invoice (AI OCR)
            </h2>
            <p className="mt-1 text-[12.5px] text-[#475569]">
              Extract supplier invoice lines from PDF, PNG, or JPG (max 5 MB)
              and inspect 3-way variance before persisting.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close OCR upload modal"
            className="pf-icon-btn shrink-0"
          >
            <XIcon size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {localError ? <ErrorNotice message={localError} /> : null}

          {/* Dropzone + One-Click Sample */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-[11px] border border-dashed p-3.5 transition-colors ${
              dragging
                ? 'border-[#2563EB] bg-[#EFF6FF]/70'
                : 'border-[#CBD5E1] bg-[#F8FAFC]'
            }`}
          >
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-white text-[#2563EB]">
                  <UploadIcon size={16} />
                </span>
                <div>
                  <div className="text-[13px] font-semibold text-[#0F172A]">
                    {result?.fileMeta?.fileName
                      ? `Loaded: ${result.fileMeta.fileName}`
                      : 'Drop invoice PDF or image here'}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[#64748B]">
                    Magic-byte verified · PDF, PNG, JPG up to 5 MB
                  </div>
                </div>
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    handleFile(file);
                  }}
                />
                <button
                  type="button"
                  disabled={isExtracting || saveAndAudit.isPending}
                  onClick={() => inputRef.current?.click()}
                  className="pf-btn"
                >
                  <FileTextIcon size={13} />
                  <span>Choose file</span>
                </button>
                <button
                  type="button"
                  disabled={isExtracting || saveAndAudit.isPending}
                  onClick={() => sampleMutation.mutate()}
                  className="pf-btn pf-btn-primary"
                >
                  <SparklesAuditIcon size={13} className="text-[#DBEAFE]" />
                  <span>
                    {sampleMutation.isPending
                      ? 'Extracting sample…'
                      : 'Test with Sample Anomaly Invoice PDF'}
                  </span>
                </button>
              </div>
            </div>

            {isExtracting ? (
              <div className="mt-3.5 space-y-2 border-t border-[#E2E8F0] pt-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#0F172A]">
                  <span className="pf-spinner !h-3.5 !w-3.5" />
                  <span>
                    Running multimodal OCR extraction &amp; 3-way match preview…
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="pf-skeleton h-8 rounded" />
                  <div className="pf-skeleton h-8 rounded" />
                  <div className="pf-skeleton h-8 rounded" />
                </div>
              </div>
            ) : null}
          </div>

          {result ? (
            <>
              {/* Active Engine + Overall Confidence Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[#475569]">Engine:</span>
                  <span className="pf-mono rounded-[5px] border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                    {result.engine}
                  </span>
                  {result.fallbackUsed ? (
                    <span className="text-[11.5px] text-[#B45309]">
                      (fallback active)
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#64748B]">Overall confidence</span>
                  <ConfidencePill
                    value={result.extracted?.confidence?.overall ?? 0}
                  />
                </div>
              </div>

              {/* Instant 3-Way Match Variance & Risk Preview */}
              {previewEval ? (
                <div className="rounded-[10px] border border-[#E2E8F0] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] pb-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                        Instant 3-Way Match Risk Preview
                      </div>
                      <div className="pf-mono mt-0.5 text-[13px] font-semibold text-[#0F172A]">
                        {result.matchedPurchaseOrder?.number} ↔{' '}
                        {result.matchedPurchaseOrder?.receiptNumbers?.length
                          ? result.matchedPurchaseOrder.receiptNumbers.join(
                              ', ',
                            )
                          : 'No GRN'}{' '}
                        ↔ {invoiceNumber || result.extracted.invoiceNumber}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge value={previewEval.matchStatus} />
                      <StatusBadge value={previewEval.severity} />
                      <span className="pf-mono rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                        Risk {previewEval.riskScore}/100
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid overflow-hidden rounded-[9px] border border-[#E2E8F0] sm:grid-cols-3">
                    <div className="border-b border-[#EEF2F6] bg-[#F8FAFC] p-3 sm:border-b-0 sm:border-r">
                      <div className="text-[11px] font-medium text-[#64748B]">
                        Extracted total
                      </div>
                      <div className="pf-num mt-1 text-[14px] font-semibold text-[#0F172A]">
                        {formatCurrencyWhole(computedTotal)}
                      </div>
                    </div>
                    <div className="border-b border-[#EEF2F6] bg-[#F8FAFC] p-3 sm:border-b-0 sm:border-r">
                      <div className="text-[11px] font-medium text-[#64748B]">
                        Fair payable basis
                      </div>
                      <div className="pf-num mt-1 text-[14px] font-semibold text-[#0F172A]">
                        {formatCurrency(previewEval.fairPayableTotalCents)}
                      </div>
                    </div>
                    <div className="bg-[#FEF2F2]/75 p-3">
                      <div className="text-[11px] font-medium text-[#991B1B]">
                        Prevented overbilling
                      </div>
                      <div className="pf-num mt-1 text-[14px] font-semibold text-[#DC2626]">
                        {formatCurrency(previewEval.preventedOverbillingCents)}
                      </div>
                    </div>
                  </div>

                  {previewEval.anomalies?.length ? (
                    <div className="mt-3 space-y-1.5">
                      {previewEval.anomalies.map((flag: any, idx: number) => (
                        <div
                          key={`${flag.code}-${idx}`}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-[7px] border border-[#E2E8F0] border-l-2 border-l-[#DC2626] bg-[#F8FAFC] px-3 py-2 text-[12px]"
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <AlertTriangleIcon
                              size={13}
                              className="mt-0.5 shrink-0 text-[#DC2626]"
                            />
                            <div className="min-w-0">
                              <span className="pf-mono text-[11px] font-semibold text-[#0F172A]">
                                {flag.code}
                              </span>{' '}
                              <span className="text-[#475569]">
                                — {flag.title}
                              </span>
                            </div>
                          </div>
                          {flag.financialImpactCents > 0 ? (
                            <span className="pf-num shrink-0 font-semibold text-[#DC2626]">
                              +{formatCurrency(flag.financialImpactCents)}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-2 rounded-[7px] border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-[12px] font-medium text-[#166534]">
                      <CheckIcon size={13} />
                      <span>
                        Zero variance detected against matched PO and GRN.
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-[9px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[12px] text-[#B45309]">
                  No exact PO match found for &ldquo;
                  {result.extracted?.poNumber || 'blank'}&rdquo;. Select an open
                  purchase order below before saving.
                </div>
              )}

              {result.matchPreview?.saveBlockedReason ? (
                <div className="rounded-[9px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[12px] text-[#B45309]">
                  {result.matchPreview.saveBlockedReason}
                </div>
              ) : null}

              {/* Editable Extracted Payload */}
              <div className="rounded-[10px] border border-[#E2E8F0] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Extracted Invoice Fields
                  </div>
                  <div className="text-[12px] text-[#475569]">
                    Detected vendor:{' '}
                    <strong className="text-[#0F172A]">
                      {result.extracted?.vendorName}
                    </strong>{' '}
                    <ConfidencePill
                      value={result.extracted?.confidence?.vendorName ?? 0}
                    />
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      Invoice number
                      <ConfidencePill
                        value={result.extracted?.confidence?.invoiceNumber ?? 0}
                      />
                    </span>
                    <input
                      className="pf-input pf-mono"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                    />
                  </label>

                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      Issue date
                      <ConfidencePill
                        value={result.extracted?.confidence?.issueDate ?? 0}
                      />
                    </span>
                    <input
                      className="pf-input pf-num"
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                    />
                  </label>

                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      Matched PO
                      <ConfidencePill
                        value={result.extracted?.confidence?.poNumber ?? 0}
                      />
                    </span>
                    <select
                      className="pf-input"
                      value={selectedPoId}
                      onChange={(e) => handlePoChange(e.target.value)}
                    >
                      <option value="">Select PO…</option>
                      {(result.candidatePurchaseOrders ?? []).map((po: any) => (
                        <option key={po.id} value={po.id}>
                          {po.number} · {po.vendorName}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      Tax (IDR)
                      <ConfidencePill
                        value={result.extracted?.confidence?.taxAmount ?? 0}
                      />
                    </span>
                    <input
                      className="pf-input pf-num"
                      type="number"
                      min="0"
                      step="1"
                      value={taxAmount}
                      onChange={(e) => setTaxAmount(e.target.value)}
                    />
                  </label>
                </div>

                {/* Line Items */}
                <div className="mt-3 overflow-x-auto rounded-[9px] border border-[#E2E8F0]">
                  <table className="pf-table">
                    <thead>
                      <tr>
                        <th>Extracted line</th>
                        <th>Mapped PO line</th>
                        <th className="text-right">Qty</th>
                        <th className="text-right">Unit price (IDR)</th>
                        <th className="text-right">Conf.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line, idx) => (
                        <tr key={idx}>
                          <td className="font-medium text-[#0F172A]">
                            {line.description}
                            <div className="text-[11px] font-normal text-[#64748B]">
                              {line.unit}
                            </div>
                          </td>
                          <td>
                            <select
                              className="pf-select-inline w-full max-w-[200px]"
                              value={line.purchaseOrderItemId}
                              onChange={(e) =>
                                setLines((curr) =>
                                  curr.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          purchaseOrderItemId: e.target.value,
                                        }
                                      : it,
                                  ),
                                )
                              }
                            >
                              <option value="">Unmapped</option>
                              {(activePo?.items ?? []).map((pi: any) => (
                                <option key={pi.id} value={pi.id}>
                                  {pi.description}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="text-right">
                            <input
                              type="number"
                              min="0.0001"
                              step="1"
                              className="pf-input pf-num ml-auto w-[78px] !py-1.5 text-right"
                              value={line.qty}
                              onChange={(e) =>
                                setLines((curr) =>
                                  curr.map((it, i) =>
                                    i === idx
                                      ? { ...it, qty: e.target.value }
                                      : it,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="text-right">
                            <input
                              type="number"
                              min="0"
                              step="1000"
                              className="pf-input pf-num ml-auto w-[130px] !py-1.5 text-right"
                              value={line.unitPrice}
                              onChange={(e) =>
                                setLines((curr) =>
                                  curr.map((it, i) =>
                                    i === idx
                                      ? { ...it, unitPrice: e.target.value }
                                      : it,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="text-right">
                            <ConfidencePill value={line.confidence} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F6] bg-[#F8FAFC] px-5 py-3.5">
          <span className="pf-num text-[12px] text-[#475569]">
            {result ? (
              <>
                Invoice total:{' '}
                <strong className="text-[#0F172A]">
                  {formatCurrencyWhole(computedTotal)}
                </strong>
              </>
            ) : (
              <span className="pf-mono text-[11px] text-[#64748B]">
                Chain: gemini-4-hydrogen → gemini-3.8-flash →
                gemini-3.5-flash-lite
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="pf-btn"
              disabled={saveAndAudit.isPending}
            >
              Cancel
            </button>
            {result ? (
              <button
                type="button"
                disabled={
                  saveAndAudit.isPending ||
                  !invoiceNumber.trim() ||
                  !selectedPoId ||
                  !lines.some(
                    (l) => l.purchaseOrderItemId && Number(l.qty) > 0,
                  )
                }
                onClick={() => saveAndAudit.mutate()}
                className="pf-btn pf-btn-primary"
              >
                <CheckIcon size={13} />
                <span>
                  {saveAndAudit.isPending
                    ? 'Saving & running audit…'
                    : 'Save & Run Audit'}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
