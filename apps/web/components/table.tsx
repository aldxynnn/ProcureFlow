export function Table({
  children,
  className = '',
  flat = false,
}: {
  children: React.ReactNode;
  className?: string;
  flat?: boolean;
}) {
  return (
    <div
      className={`pf-table-wrap ${flat ? 'pf-table-flat' : ''} ${className}`.trim()}
    >
      <table className="pf-table">{children}</table>
    </div>
  );
}

export function Th({
  children,
  className = '',
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return <th className={className}>{children}</th>;
}

export function Td({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={className}>{children}</td>;
}
