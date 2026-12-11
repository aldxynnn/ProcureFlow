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
  const primaryFill = inverted ? 'var(--on-accent)' : 'var(--ink-primary)';
  const accentFill = 'var(--accent)';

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
      {/* Geometric architectural ribbon mark inspired by Quantix precision telemetry */}
      <path
        d="M5 7C5 5.89543 5.89543 5 7 5H13.5C15.433 5 17 6.567 17 8.5V15H10.5C7.46243 15 5 12.5376 5 9.5V7Z"
        fill={primaryFill}
      />
      <path
        d="M15 17H21.5C24.5376 17 27 19.4624 27 22.5V25C27 26.1046 26.1046 27 25 27H18.5C16.567 27 15 25.433 15 23.5V17Z"
        fill={primaryFill}
      />
      <path
        d="M17 5H24C25.6569 5 27 6.34315 27 8V13.5C27 14.3284 26.3284 15 25.5 15H19.5C18.1193 15 17 13.8807 17 12.5V5Z"
        fill={accentFill}
      />
      <path
        d="M5 18.5C5 17.6716 5.67157 17 6.5 17H12.5C13.8807 17 15 18.1193 15 19.5V27H8C6.34315 27 5 25.6569 5 24V18.5Z"
        fill={primaryFill}
        fillOpacity="0.32"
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
