import Link from 'next/link';
import { BrandLogo } from '../components/brand-logo';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-[460px]">
        <div className="mb-4">
          <BrandLogo size="sm" showTagline={false} />
        </div>
        <div className="pf-panel p-6">
          <div className="pf-eyebrow">404 / Not found</div>
          <h1 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
            That workspace page does not exist.
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            The requested link may have moved or requires signing in to an
            active workspace.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link className="pf-btn pf-btn-primary" href="/dashboard">
              Go to dashboard
            </Link>
            <Link className="pf-btn" href="/">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
