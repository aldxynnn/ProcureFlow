import React, { useId } from 'react';

export function BrandMark({
  size = 32,
  inverted = false,
  className = '',
}: {
  size?: number;
  inverted?: boolean;
  className?: string;
}) {
  const gradId = useId().replace(/:/g, '');
  const tileFill = inverted ? '#FFFFFF' : `url(#pf-cobalt-${gradId})`;
  const tileStroke = inverted ? '#E2E8F0' : '#1D4ED8';
  const railPrimary = inverted ? '#2563EB' : '#FFFFFF';
  const railSecondary = inverted ? '#3B82F6' : '#FFFFFF';
  const railAccent = inverted ? '#93C5FD' : '#BFDBFE';
  const chevronStroke = inverted ? '#1D4ED8' : '#DBEAFE';
  const nodeFill = inverted ? '#2563EB' : '#FFFFFF';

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
      {!inverted ? (
        <defs>
          <linearGradient
            id={`pf-cobalt-${gradId}`}
            x1="1"
            y1="1"
            x2="31"
            y2="31"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
      ) : null}
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8"
        fill={tileFill}
        stroke={tileStroke}
        strokeWidth="1"
      />
      {/* Three precision reconciliation rails: PO, GRN, Invoice */}
      <rect
        x="7"
        y="8.5"
        width="11.5"
        height="2.75"
        rx="1.375"
        fill={railPrimary}
      />
      <rect
        x="7"
        y="14.625"
        width="14.5"
        height="2.75"
        rx="1.375"
        fill={railSecondary}
        fillOpacity="0.9"
      />
      <rect
        x="7"
        y="20.75"
        width="9.5"
        height="2.75"
        rx="1.375"
        fill={railAccent}
      />
      {/* Verified 3-way convergence chevron & alignment node */}
      <path
        d="M20.5 9.2L25 16L20.5 22.8"
        stroke={chevronStroke}
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21.5" cy="10" r="1.35" fill={nodeFill} />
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
