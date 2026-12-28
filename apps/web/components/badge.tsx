'use client';
import { useLanguage } from './language';
const label = (value: string) => value.replaceAll('_', ' ');

export function StatusBadge({ value }: { value: string }) {
  const { tr, lang } = useLanguage();
  const upper = String(value ?? '').toUpperCase();
  const danger =
    upper.includes('REJECT') ||
    upper.includes('DISPUTE') ||
    upper === 'CANCELLED' ||
    upper === 'DISCREPANCY' ||
    upper === 'MISMATCH' ||
    upper === 'FLAGGED' ||
    upper === 'CRITICAL' ||
    upper === 'HIGH' ||
    upper === 'FAILED' ||
    upper === 'UNAVAILABLE' ||
    upper === 'UNREACHABLE';
  const success =
    upper === 'APPROVED' ||
    upper === 'APPROVE' ||
    upper === 'VERIFIED' ||
    upper === 'MATCH' ||
    upper === 'MATCHED' ||
    upper === 'LOW' ||
    upper === 'ACTIVE' ||
    upper === 'FULLY_RECEIVED' ||
    upper === 'CLOSED' ||
    upper === 'SELECTED' ||
    upper === 'COMPLETED' ||
    upper === 'HEALTHY' ||
    upper === 'READY' ||
    upper === 'CONNECTED' ||
    upper === 'LIVE';
  const progress =
    upper === 'PENDING_APPROVAL' ||
    upper === 'SUBMITTED' ||
    upper === 'MATCHING' ||
    upper === 'PARTIAL_VARIANCE' ||
    upper === 'MINOR_VARIANCE' ||
    upper === 'REVIEW_NEEDED' ||
    upper === 'HOLD_FOR_REVIEW' ||
    upper === 'HELD_FOR_REVIEW' ||
    upper === 'MEDIUM' ||
    upper === 'WARNING' ||
    upper === 'OPEN' ||
    upper === 'ISSUED' ||
    upper === 'PARTIALLY_RECEIVED' ||
    upper === 'QUEUED' ||
    upper === 'PROCESSING' ||
    upper === 'DEGRADED' ||
    upper === 'DRAFT';

  const toneClass = danger
    ? 'pf-badge pf-badge-danger'
    : success
      ? 'pf-badge pf-badge-success'
      : progress
        ? 'pf-badge pf-badge-progress'
        : 'pf-badge pf-badge-neutral';

  return (
    <span className={toneClass}>
      <span className="pf-badge-dot" aria-hidden="true" />
      <span>
        {lang === 'id' && tr(upper) !== upper ? tr(upper) : label(upper)}
      </span>
    </span>
  );
}
