import { useId } from 'react';
export function BrandMark({
  size = 32,
  inverted = false,
  className = '',
}: {
  size?: number;
  inverted?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      aria-hidden="true"
      className={className}
      viewBox="0 0 41 36"
      color={inverted ? '#d1dfff' : 'var(--accent)'}
    >
      <defs>
        <linearGradient id={id} x1="0" x2=".7" y1=".3" y2=".8">
          <stop stopColor="#83aeff" />
          <stop offset=".48" stopColor="#4267ff" />
          <stop offset="1" stopColor="#1d32c9" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M1 34 12.8 6.8A9.2 9.2 0 0 1 21.2 1H30a10 10 0 0 1 0 20H19.6l3.2-7.4h6.4a2.65 2.65 0 1 0 0-5.3h-7.4a2.9 2.9 0 0 0-2.7 1.8l-8.4 19.4A7.6 7.6 0 0 1 3.8 34Z"
      />
      <path
        fill="currentColor"
        d="m11.8 34 4.6-10.3h13.8a8 8 0 0 1-7.9 5.6h-1.5a8.1 8.1 0 0 1-7.1 4.7Z"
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
