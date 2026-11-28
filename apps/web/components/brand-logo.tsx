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
  const tileFill = inverted ? '#143545' : '#0d4f67';
  const tileStroke = inverted ? '#2a586b' : 'rgba(255, 255, 255, 0.08)';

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
        rx="8"
        fill={tileFill}
        stroke={tileStroke}
        strokeWidth="1"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9 9.25C9 8.56 9.56 8 10.25 8H18.4C21.6 8 23.6 9.95 23.6 12.95C23.6 15.95 21.6 17.9 18.4 17.9H12.75V22.75C12.75 23.44 12.19 24 11.5 24H10.25C9.56 24 9 23.44 9 22.75V9.25ZM12.75 11.35V14.55H17.95C19.3 14.55 20.05 13.9 20.05 12.95C20.05 12 19.3 11.35 17.95 11.35H12.75Z"
        fill="#FFFFFF"
      />
      <path
        d="M15.4 20.6H21.25L23.75 22.3L21.25 24H15.4V20.6Z"
        fill="#7CD0D9"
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
  const iconSize = size === 'sm' ? 28 : 36;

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
