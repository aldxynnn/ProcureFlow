'use client';
import { flagText } from '../lib/audit-display';
import { useLanguage } from './language';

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

function ConfidenceFlag({
  value,
  alwaysShow = false,
}: {
  value: number;
  alwaysShow?: boolean;
}) {
  const { tr } = useLanguage();
  const pct = Math.round(Math.max(0, Math.min(1, Number(value || 0))) * 100);
  if (!alwaysShow && pct >= 90) return null;

  const tone =
    pct >= 88
      ? 'border-accent-border bg-accent-soft text-accent-deep'
      : pct >= 70
        ? 'border-warning-border bg-warning-soft text-warning'
        : 'border-line bg-subtle text-ink-secondary';

  return (
    <span
      className={`pf-mono inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium ${tone}`}
      title={tr('Extraction confidence score')}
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
  const { tr, lang } = useLanguage();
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
        throw new Error(
          tr('Could not load bundled sample anomaly invoice PDF.'),
        );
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
      if (!cleanNo) throw new Error(tr('Invoice number is required.'));
      if (!selectedPoId) throw new Error(tr('Select a target purchase order.'));
      const mapped = lines
        .filter((l) => l.purchaseOrderItemId && Number(l.qty) > 0)
        .map((l) => ({
          purchaseOrderItemId: l.purchaseOrderItemId,
          quantityInvoiced: Number(l.qty),
          unitPrice: Number(l.unitPrice || 0),
        }));
      if (!mapped.length) {
        throw new Error(
          tr('At least one mapped PO line item with quantity > 0 is required.'),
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
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setLocalError(
        tr('Unsupported format. Upload a PDF, PNG, or JPG invoice.'),
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError(tr('File exceeds the 5 MB maximum upload limit.'));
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
      className="pf-modal-overlay print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ocr-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="pf-modal-panel pf-ocr flex max-h-[90dvh] w-full max-w-[840px] flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line-subtle px-5 py-4">
          <div className="min-w-0">
            <div className="pf-eyebrow">{tr('Invoice Document Intake')}</div>
            <h2
              id="ocr-modal-title"
              className="text-lg font-semibold tracking-[-0.02em] text-ink"
            >
              {tr('Upload Invoice (AI OCR)')}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              {tr(
                'Extract supplier invoice lines from PDF, PNG, or JPG and verify 3-way variance before saving.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={tr('Close OCR upload modal')}
            className="pf-icon-btn shrink-0"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Body — Flat Hairline Sections (no nested card soup) */}
        <div className="flex-1 divide-y divide-line-subtle overflow-y-auto">
          {localError ? (
            <div className="px-5 py-4">
              <ErrorNotice message={tr(localError)} />
            </div>
          ) : null}

          {/* Dropzone + Sample Action */}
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
            className={`px-5 py-4 transition-colors ${
              dragging ? 'bg-accent-soft' : 'bg-subtle'
            }`}
          >
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-line bg-surface text-accent">
                  <UploadIcon size={16} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink">
                    {result?.fileMeta?.fileName
                      ? tr('Loaded: {0}', result.fileMeta.fileName)
                      : tr('Drop invoice PDF or image here')}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-tertiary">
                    {tr('Accepted formats: PDF, PNG, or JPG up to 5 MB')}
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
                  <FileTextIcon size={14} />
                  <span>{tr('Choose file')}</span>
                </button>
                <button
                  type="button"
                  disabled={isExtracting || saveAndAudit.isPending}
                  onClick={() => sampleMutation.mutate()}
                  className={result ? 'pf-btn' : 'pf-btn pf-btn-primary'}
                >
                  <UploadIcon size={14} />
                  <span>
                    {sampleMutation.isPending
                      ? tr('Extracting sample…')
                      : tr('Test with Sample Anomaly Invoice PDF')}
                  </span>
                </button>
              </div>
            </div>

            {isExtracting ? (
              <div className="mt-3.5 space-y-2 border-t border-line pt-3">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <span className="pf-spinner" />
                  <span>
                    {tr(
                      'Extracting invoice lines and computing 3-way match preview…',
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="pf-skeleton h-8" />
                  <div className="pf-skeleton h-8" />
                  <div className="pf-skeleton h-8" />
                </div>
              </div>
            ) : null}
          </div>

          {result ? (
            <>
              {/* Instant 3-Way Match Risk Preview */}
              <div className="px-5 py-4">
                {previewEval ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                      <div>
                        <div className="pf-label">
                          {tr('Instant 3-Way Match Risk Preview')}
                        </div>
                        <div className="pf-mono mt-1 text-sm font-semibold text-ink">
                          {result.matchedPurchaseOrder?.number} ↔{' '}
                          {result.matchedPurchaseOrder?.receiptNumbers?.length
                            ? result.matchedPurchaseOrder.receiptNumbers.join(
                                ', ',
                              )
                            : tr('No GRN')}{' '}
                          ↔ {invoiceNumber || result.extracted.invoiceNumber}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge value={previewEval.matchStatus} />
                        <StatusBadge value={previewEval.severity} />
                        <span className="pf-mono rounded-sm border border-line bg-subtle px-2 py-0.5 text-xs font-semibold text-ink">
                          {tr('Risk')} {previewEval.riskScore}/100
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-ink-tertiary">
                          <span>OCR</span>
                          <ConfidenceFlag
                            value={result.extracted?.confidence?.overall ?? 0}
                            alwaysShow
                          />
                        </span>
                      </div>
                    </div>

                    <div className="grid border-y border-line sm:grid-cols-3">
                      <div className="border-b border-line-subtle bg-subtle px-3.5 py-2.5 sm:border-b-0 sm:border-r">
                        <div className="pf-label">{tr('Extracted total')}</div>
                        <div className="pf-num mt-1 text-md font-semibold text-ink">
                          {formatCurrencyWhole(computedTotal)}
                        </div>
                      </div>
                      <div className="border-b border-line-subtle bg-subtle px-3.5 py-2.5 sm:border-b-0 sm:border-r">
                        <div className="pf-label">
                          {tr('Fair payable basis')}
                        </div>
                        <div className="pf-num mt-1 text-md font-semibold text-ink">
                          {formatCurrency(previewEval.fairPayableTotalCents)}
                        </div>
                      </div>
                      <div className="bg-danger-soft px-3.5 py-2.5">
                        <div className="pf-label text-danger">
                          {tr('Potential overbilling')}
                        </div>
                        <div className="pf-num mt-1 text-md font-semibold text-danger">
                          {formatCurrency(
                            previewEval.preventedOverbillingCents,
                          )}
                        </div>
                      </div>
                    </div>

                    {previewEval.anomalies?.length ? (
                      <ul className="mt-3 divide-y divide-line-subtle border-b border-line-subtle">
                        {previewEval.anomalies.map((flag: any, idx: number) => (
                          <li
                            key={`${flag.code}-${idx}`}
                            className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
                          >
                            <div className="flex min-w-0 items-start gap-2">
                              <AlertTriangleIcon
                                size={14}
                                className="mt-0.5 shrink-0 text-danger"
                              />
                              <div className="min-w-0">
                                <span className="pf-mono text-xs font-semibold text-ink">
                                  {flag.code}
                                </span>{' '}
                                <span className="text-ink-secondary">
                                  — {flagText(flag, lang).title}
                                </span>
                              </div>
                            </div>
                            {flag.financialImpactCents > 0 ? (
                              <span className="pf-num shrink-0 font-semibold text-danger">
                                +{formatCurrency(flag.financialImpactCents)}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="mt-3 flex items-center gap-2 rounded-sm border border-success-border bg-success-soft px-3 py-2 text-sm font-medium text-success">
                        <CheckIcon size={14} />
                        <span>
                          {tr(
                            'Zero variance detected against matched PO and GRN.',
                          )}
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-sm border border-warning-border bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
                    {tr('No exact PO match found for &ldquo;')}
                    {result.extracted?.poNumber || 'blank'}
                    {tr(
                      '&rdquo;. Select an open purchase order below before saving.',
                    )}
                  </div>
                )}

                {result.matchPreview?.saveBlockedReason ? (
                  <div className="mt-3 rounded-sm border border-warning-border bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
                    {result.matchPreview.saveBlockedReason}
                  </div>
                ) : null}
              </div>

              {/* Editable Extracted Payload */}
              <div className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="pf-card-title">
                    {tr('Extracted invoice fields')}
                  </div>
                  <div className="flex items-center gap-1.5 text-sm text-ink-secondary">
                    <span>{tr('Detected vendor:')}</span>
                    <strong className="text-ink">
                      {result.extracted?.vendorName}
                    </strong>
                    <ConfidenceFlag
                      value={result.extracted?.confidence?.vendorName ?? 0}
                    />
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      {tr('Invoice number')}
                      <ConfidenceFlag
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
                      {tr('Issue date')}
                      <ConfidenceFlag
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
                      {tr('Matched PO')}
                      <ConfidenceFlag
                        value={result.extracted?.confidence?.poNumber ?? 0}
                      />
                    </span>
                    <select
                      className="pf-input"
                      value={selectedPoId}
                      onChange={(e) => handlePoChange(e.target.value)}
                    >
                      <option value="">{tr('Select PO…')}</option>
                      {(result.candidatePurchaseOrders ?? []).map((po: any) => (
                        <option key={po.id} value={po.id}>
                          {po.number} · {po.vendorName}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="pf-field">
                    <span className="flex items-center justify-between gap-1">
                      {tr('Tax (IDR)')}
                      <ConfidenceFlag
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
                <div className="pf-records pf-records-lines pf-ocr-lines mt-4 overflow-x-auto border-y border-line">
                  <table className="pf-table">
                    <thead>
                      <tr>
                        <th>{tr('Extracted line')}</th>
                        <th>{tr('Mapped PO line')}</th>
                        <th className="text-right">{tr('Qty')}</th>
                        <th className="text-right">{tr('Unit price (IDR)')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line, idx) => (
                        <tr key={idx}>
                          <td
                            data-label="Item"
                            className="font-medium text-ink"
                          >
                            <div className="flex items-center gap-1.5">
                              <span>{line.description}</span>
                              <ConfidenceFlag value={line.confidence} />
                            </div>
                            <div className="text-xs font-normal text-ink-tertiary">
                              {line.unit}
                            </div>
                          </td>
                          <td data-label="Order line">
                            <select
                              aria-label={tr(
                                'Mapped PO line for {0}',
                                line.description,
                              )}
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
                              <option value="">{tr('Unmapped')}</option>
                              {(activePo?.items ?? []).map((pi: any) => (
                                <option key={pi.id} value={pi.id}>
                                  {pi.description}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td data-label="Quantity" className="text-right">
                            <input
                              aria-label={tr(
                                'Quantity for {0}',
                                line.description,
                              )}
                              type="number"
                              min="0.0001"
                              step="1"
                              className="pf-input pf-num ml-auto w-[84px] text-right"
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
                          <td
                            data-label="Unit price (IDR)"
                            className="text-right"
                          >
                            <input
                              aria-label={tr(
                                'Unit price for {0}',
                                line.description,
                              )}
                              type="number"
                              min="0"
                              step="1000"
                              className="pf-input pf-num ml-auto w-[136px] text-right"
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-subtle px-5 py-3.5">
          <span className="pf-num text-sm text-ink-secondary">
            {result ? (
              <>
                {tr('Invoice total:')}{' '}
                <strong className="text-ink">
                  {formatCurrencyWhole(computedTotal)}
                </strong>
              </>
            ) : (
              <span className="text-xs text-ink-tertiary">
                {tr(
                  'Review extracted line items and 3-way variance before saving to the ledger.',
                )}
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
              {tr('Cancel')}
            </button>
            {result ? (
              <button
                type="button"
                disabled={
                  saveAndAudit.isPending ||
                  !invoiceNumber.trim() ||
                  !selectedPoId ||
                  !lines.some((l) => l.purchaseOrderItemId && Number(l.qty) > 0)
                }
                onClick={() => saveAndAudit.mutate()}
                className="pf-btn pf-btn-primary"
              >
                <CheckIcon size={14} />
                <span>
                  {saveAndAudit.isPending
                    ? tr('Saving & running audit…')
                    : tr('Save & Run Audit')}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
