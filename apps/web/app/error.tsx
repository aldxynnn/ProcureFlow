'use client';

import { useEffect } from 'react';
import { captureClientException } from '../lib/sentry';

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
    <div className="flex min-h-screen items-center justify-center bg-[#F6F6F4] p-6">
      <div className="pf-panel w-full max-w-[480px] p-7">
        <div className="pf-eyebrow">Workspace error</div>
        <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[#111315]">
          This workspace view could not be loaded.
        </h1>
        <p className="mt-2 text-[13px] leading-[1.5] text-[#4A4F55]">
          The application recovered cleanly through the error boundary. Retry
          the current view or return to the workspace overview.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="pf-btn pf-btn-primary"
            onClick={() => reset()}
          >
            Retry
          </button>
          <a className="pf-btn" href="/dashboard">
            Back to workspace
          </a>
        </div>
      </div>
    </div>
  );
}
