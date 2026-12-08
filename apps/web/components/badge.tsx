const label = (value: string) => value.replaceAll('_', ' ');

export function StatusBadge({ value }: { value: string }) {
  const danger =
    value.includes('REJECT') ||
    value.includes('DISPUTE') ||
    value === 'CANCELLED' ||
    value === 'DISCREPANCY' ||
    value === 'MISMATCH' ||
    value === 'FLAGGED' ||
    value === 'CRITICAL' ||
    value === 'HIGH';
  const success =
    value === 'APPROVED' ||
    value === 'APPROVE' ||
    value === 'VERIFIED' ||
    value === 'MATCH' ||
    value === 'MATCHED' ||
    value === 'LOW' ||
    value === 'ACTIVE' ||
    value === 'FULLY_RECEIVED' ||
    value === 'CLOSED' ||
    value === 'SELECTED';
  const progress =
    value === 'PENDING_APPROVAL' ||
    value === 'SUBMITTED' ||
    value === 'MATCHING' ||
    value === 'PARTIAL_VARIANCE' ||
    value === 'MINOR_VARIANCE' ||
    value === 'HOLD_FOR_REVIEW' ||
    value === 'HELD_FOR_REVIEW' ||
    value === 'MEDIUM' ||
    value === 'WARNING' ||
    value === 'OPEN' ||
    value === 'ISSUED' ||
    value === 'PARTIALLY_RECEIVED' ||
    value === 'DRAFT';

  const toneClass = danger
    ? 'pf-badge pf-badge-danger'
    : success
      ? 'pf-badge pf-badge-success'
      : progress
        ? 'pf-badge pf-badge-progress'
        : 'pf-badge pf-badge-neutral';

  return (
    <span className={toneClass}>
      <span className="pf-badge-dot" />
      {label(value)}
    </span>
  );
}
