import React from 'react';

export function BrandMark({
  size = 32,
  inverted = false,
  className = '',
}: {
  size?: number;
  inverted?: boolean;
  className?: string;
}) {
  const tileFill = inverted ? 'var(--bg-surface)' : 'var(--accent)';
  const tileStroke = inverted ? 'var(--border-default)' : 'var(--accent-hover)';
  const railPrimary = inverted ? 'var(--accent)' : 'var(--on-accent)';
  const railAccent = inverted ? 'var(--accent-border)' : 'var(--on-accent)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="6"
        fill={tileFill}
        stroke={tileStroke}
        strokeWidth="1"
      />
      {/* Three reconciliation ledger rails: PO, GRN, Invoice */}
      <rect x="7" y="8.5" width="11.5" height="2.6" rx="1.3" fill={railPrimary} />
      <rect
        x="7"
        y="14.7"
        width="14.5"
        height="2.6"
        rx="1.3"
        fill={railPrimary}
        fillOpacity="0.88"
      />
      <rect
        x="7"
        y="20.9"
        width="9.5"
        height="2.6"
        rx="1.3"
        fill={railAccent}
        fillOpacity="0.65"
      />
      <path
        d="M20.5 9.4L25 16L20.5 22.6"
        stroke={railPrimary}
        strokeOpacity="0.92"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandLogo({
  inverted = false,
  size = 'md',
  showTagline = true,
  className = '',
}: {
  inverted?: boolean;
  size?: 'sm' | 'md';
  showTagline?: boolean;
  className?: string;
}) {
  const iconSize = size === 'sm' ? 28 : 32;

  return (
    <div className={`pf-brand-lockup ${className}`.trim()}>
      <div
        className={size === 'sm' ? 'pf-sidebar-brand-logo' : 'pf-brand-logo'}
      >
        <BrandMark size={iconSize} inverted={inverted} />
      </div>

      <div className="pf-brand-wordmark-wrap">
        <div
          className={`pf-brand-wordmark ${
            size === 'sm' ? 'pf-brand-wordmark-sm' : ''
          } ${inverted ? 'is-inverted' : ''}`.trim()}
        >
          <span className="pf-brand-procure">Procure</span>
          <span className="pf-brand-flow">Flow</span>
        </div>

        {showTagline ? (
          <div className="pf-brand-tagline">Procurement control</div>
        ) : null}
      </div>
    </div>
  );
}
