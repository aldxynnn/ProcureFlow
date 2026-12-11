'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { LAST_ORG_SLUG_KEY, useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { BrandLogo } from '../components/brand-logo';
import { ThemeToggle } from '../components/theme-toggle';
import {
  AlertTriangleIcon,
  ChevronRightIcon,
  LayersMatchIcon,
} from '../components/icons';

function formatConnectionError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(err.message)) {
      return 'Could not reach the API server. Start the backend service and try again.';
    }
    return err.message;
  }
  return fallback;
}

export default function LoginPage() {
  const router = useRouter();
  const { user, login, startDemo } = useAuth();

  const setup = useQuery({
    queryKey: ['setup-status'],
    queryFn: api.setupStatus,
    staleTime: 30000,
    retry: false,
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [formError, setFormError] = useState('');
  const [demoError, setDemoError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    try {
      const savedSlug = window.localStorage.getItem(LAST_ORG_SLUG_KEY);
      if (savedSlug) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSlug(savedSlug);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (user) {
      router.replace('/dashboard');
    }
  }, [user, router]);

  if (user) {
    return null;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError('');
    setDemoError('');

    try {
      await login(email.trim(), password, slug.trim() || undefined);
      router.replace('/dashboard');
    } catch (err) {
      setFormError(
        formatConnectionError(err, 'Unable to sign in to the workspace.'),
      );
    } finally {
      setBusy(false);
    }
  }

  async function launchDemo() {
    if (busy || demoLoading) return;
    setDemoLoading(true);
    setDemoError('');
    setFormError('');
    try {
      await startDemo('ADMIN');
      router.replace('/dashboard');
    } catch (err) {
      setDemoError(
        formatConnectionError(
          err,
          'Unable to launch the live demo sandbox right now.',
        ),
      );
    } finally {
      setDemoLoading(false);
    }
  }

  const canRegister = setup.data?.registrationEnabled !== false;
  const isFirstRun = !setup.isLoading && setup.data && !setup.data.initialized;

  return (
    <main className="pf-auth-backdrop flex flex-col items-center justify-center px-4 py-4 sm:px-6">
      <div className="w-full max-w-[420px]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <BrandLogo size="md" showTagline={false} />
          <ThemeToggle compact />
        </div>

        <form onSubmit={submit} className="pf-auth-card">
          <div>
            <h1 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              Open your workspace
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Sign in with your organization account or open the 5-role demo
              sandbox.
            </p>
          </div>

          <div className="mt-4">
            <button
              type="button"
              disabled={busy || demoLoading}
              onClick={launchDemo}
              className="pf-btn pf-btn-primary w-full justify-between px-3.5 text-sm font-medium"
            >
              <span className="flex items-center gap-2">
                <LayersMatchIcon size={15} />
                <span>
                  {demoLoading
                    ? 'Opening demo sandbox…'
                    : 'Try Live Demo (One-Click)'}
                </span>
              </span>
              <ChevronRightIcon size={15} />
            </button>
            <p className="mt-1.5 text-xs text-ink-tertiary">
              Preloaded procurement ledger with 5 RBAC roles · No signup
              required
            </p>

            {demoError ? (
              <div className="pf-notice pf-notice-error mt-2.5" role="alert">
                <AlertTriangleIcon
                  size={15}
                  className="mt-0.5 shrink-0 text-danger"
                />
                <div className="min-w-0">
                  <strong>Demo sandbox unavailable</strong>
                  <p>{demoError}</p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="my-3.5 flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-xs font-medium text-ink-tertiary">
              or sign in with email
            </span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-2.5">
            <label className="pf-field">
              <span>Email</span>
              <input
                required
                className="pf-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="finance@company.co.id"
                autoComplete="email"
              />
            </label>

            <label className="pf-field">
              <span>Password</span>
              <input
                required
                className="pf-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
              />
            </label>

            <div>
              <button
                type="button"
                aria-expanded={showSlug}
                onClick={() => setShowSlug((prev) => !prev)}
                className="inline-flex min-h-[32px] items-center text-xs font-medium text-ink-secondary transition-colors hover:text-accent sm:min-h-[24px]"
              >
                {showSlug
                  ? '− Hide workspace slug'
                  : slug.trim()
                    ? `Workspace slug: ${slug.trim()} (edit)`
                    : '+ Specify workspace slug (optional)'}
              </button>

              {showSlug ? (
                <div className="mt-1">
                  <input
                    aria-label="Workspace slug (optional)"
                    className="pf-input pf-mono text-sm"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="e.g. surya-manufaktur"
                    autoComplete="organization"
                  />
                </div>
              ) : null}
            </div>

            {formError ? (
              <div className="pf-notice pf-notice-error" role="alert">
                <AlertTriangleIcon
                  size={15}
                  className="mt-0.5 shrink-0 text-danger"
                />
                <div className="min-w-0">
                  <strong>Sign in failed</strong>
                  <p>{formError}</p>
                </div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="pf-btn pf-btn-obsidian w-full font-semibold"
            >
              <span>{busy ? 'Signing in…' : 'Sign in'}</span>
            </button>
          </div>

          {canRegister ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-sm text-ink-secondary">
              <span>
                {isFirstRun ? 'First-time setup?' : 'New organization?'}
              </span>
              <Link
                href="/register"
                className="pf-link inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold"
              >
                <span>
                  {isFirstRun ? 'Create first workspace' : 'Create a workspace'}
                </span>
                <ChevronRightIcon size={14} />
              </Link>
            </div>
          ) : null}
        </form>
      </div>
    </main>
  );
}
