export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="pf-page-header">
      <div className="min-w-0">
        <div className="pf-eyebrow">{eyebrow ?? 'ProcureFlow'}</div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="pf-page-title">{title}</h1>
          {meta}
        </div>
        {description ? (
          <p className="pf-page-description">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
