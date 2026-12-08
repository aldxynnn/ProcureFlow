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
  const tileFill = inverted ? '#0F2936' : '#0B3B4E';
  const tileStroke = inverted ? 'rgba(125, 211, 224, 0.24)' : '#082C3B';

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
        rx="7.5"
        fill={tileFill}
        stroke={tileStroke}
        strokeWidth="1"
      />
      {/* Three precision procurement rails: PO, GRN, Invoice */}
      <rect x="7" y="8.5" width="11.5" height="3" rx="1.5" fill="#FFFFFF" />
      <rect
        x="7"
        y="14.5"
        width="14.5"
        height="3"
        rx="1.5"
        fill="#FFFFFF"
        fillOpacity="0.9"
      />
      <rect
        x="7"
        y="20.5"
        width="9.5"
        height="3"
        rx="1.5"
        fill="#7DD3E0"
      />
      {/* Verified 3-way convergence chevron & alignment node */}
      <path
        d="M20.5 9.2L25 16L20.5 22.8"
        stroke="#7DD3E0"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21.5" cy="10" r="1.35" fill="#FFFFFF" />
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
  const iconSize = size === 'sm' ? 28 : 34;

  return (
    <div className={`pf-brand-lockup ${className}`.trim()}>
      <div
        className={
          size === 'sm' ? 'pf-sidebar-brand-logo' : 'pf-brand-logo'
        }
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
