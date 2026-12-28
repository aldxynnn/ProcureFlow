import type { CSSProperties, ReactNode } from 'react';

const marks: Record<string, [string, ReactNode]> = {
  'Vanguard Cybernetics': [
    '#375eea',
    <svg key="mark" viewBox="0 0 32 32">
      <path d="M1 5h7l8 14L24 5h7L16 30zM12 5h8l-4 7z" />
    </svg>,
  ],
  'Cakra Analitika Nusantara': [
    '#099b80',
    <svg key="mark" viewBox="0 0 32 32">
      <path fillRule="evenodd" d="M28 8a14 14 0 1 0 0 16l-7-5a6 6 0 1 1 0-6Z" />
      <circle cx="26" cy="16" r="3.2" />
    </svg>,
  ],
  'Baja Presisi Industri': [
    '#8b64da',
    <svg key="mark" viewBox="0 0 32 32">
      <path d="M4 3h14L4 17zm0 17L21 3h7v7L9 29H4zm9 9 15-15v15z" />
    </svg>,
  ],
  'Samudra Logistik Nusantara': [
    '#178ac7',
    <svg key="mark" viewBox="0 0 32 32">
      <path d="M1 11q5-10 15-5t15-2q-4 11-15 6T1 11m0 8q5-10 15-5t15-2q-4 11-15 6T1 19m0 8q5-10 15-5t15-2q-4 11-15 6T1 27" />
    </svg>,
  ],
  'Nusantara Cloud Systems': [
    '#dd7831',
    <svg key="mark" viewBox="0 0 32 32">
      <path d="M2 26V7h7l12 12v9L9 16v10zm21 0V6h7v20z" />
    </svg>,
  ],
};

export function SupplierMark({ name }: { name: string }) {
  const [color, mark] = marks[name] ?? [
    'var(--accent)',
    name.slice(0, 2).toUpperCase(),
  ];
  return (
    <span
      className="s-sign"
      aria-hidden="true"
      style={{ '--vendor': color } as CSSProperties}
    >
      {mark}
    </span>
  );
}
export function SupplierName({
  name,
  detail,
}: {
  name: string;
  detail?: string;
}) {
  return (
    <span className="pf-supplier-name">
      <SupplierMark name={name} />
      <span>
        {name}
        {detail && <small>{detail}</small>}
      </span>
    </span>
  );
}
