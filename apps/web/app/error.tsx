'use client';

import { useEffect } from 'react';
import { captureClientException } from '../lib/sentry';
import { BrandLogo } from '../components/brand-logo';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureClientException(
      error,
      error?.digest ? { digest: error.digest } : undefined,
    );
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-[460px]">
        <div className="mb-4">
          <BrandLogo size="sm" showTagline={false} />
        </div>
        <div className="pf-panel p-6">
          <div className="pf-eyebrow">Workspace interrupted</div>
          <h1 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
            This view could not be loaded.
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Something interrupted loading this page. Retry the current view or
            return to your workspace overview.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              className="pf-btn pf-btn-primary"
              onClick={() => reset()}
            >
              Retry view
            </button>
            <a className="pf-btn" href="/dashboard">
              Back to workspace
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
