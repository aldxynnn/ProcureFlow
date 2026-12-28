'use client';
import { useLanguage } from './language';

import { AlertTriangleIcon } from './icons';

export function ErrorNotice({ message }: { message: string }) {
  const { tr } = useLanguage();
  return (
    <div className="pf-notice pf-notice-error" role="alert">
      <AlertTriangleIcon size={16} className="mt-0.5 shrink-0 text-danger" />
      <div className="min-w-0">
        <strong>{tr('Action could not be completed')}</strong>
        <p>{tr(message)}</p>
      </div>
    </div>
  );
}

export function EmptyNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="pf-empty">
      <span className="pf-empty-mark" aria-hidden="true">
        —
      </span>
      <p>{children}</p>
    </div>
  );
}
