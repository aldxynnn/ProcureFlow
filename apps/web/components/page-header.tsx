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
    <header className="pf-page-header">
      <div className="min-w-0">
        {eyebrow ? <div className="pf-eyebrow">{eyebrow}</div> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="pf-page-title">{title}</h1>
          {meta}
        </div>
        {description ? (
          <p className="pf-page-description">{description}</p>
        ) : null}
      </div>
      {action ? (
        <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">
          {action}
        </div>
      ) : null}
    </header>
  );
}
