'use client';
import { useLanguage } from '../../components/language';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, isTransientServerWakeupError } from '../../lib/api';
import { useAuth, LAST_ORG_SLUG_KEY } from '../../lib/auth';
import { AccessFrame } from '../../components/access-frame';
import {
  AlertTriangleIcon,
  EyeIcon,
  EyeOffIcon,
  ChevronRightIcon,
} from '../../components/icons';
function formatConnectionError(err: unknown, fallback: string): string {
  if (isTransientServerWakeupError(err)) {
    return 'Your workspace is starting. Please try again in a moment.';
  }
  if (err instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(err.message)) {
      return 'Could not reach the API server. Start the backend service and try again.';
    }
    return err.message;
  }
  return fallback;
}
export default function LoginPage() {
  const { tr } = useLanguage();
  const router = useRouter();
  const { user, login } = useAuth();

  const setup = useQuery({
    queryKey: ['setup-status'],
    queryFn: api.setupStatus,
    staleTime: 30000,
    retry: false,
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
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
  const canRegister = setup.data?.registrationEnabled !== false;
  const isFirstRun = !setup.isLoading && setup.data && !setup.data.initialized;
  return (
    <AccessFrame>
      <form onSubmit={submit} className="pf-auth-card">
        <div>
          <h1>{tr('Open your workspace')}</h1>
          <p className="mt-2 mb-6 text-ink-secondary">
            {tr('Sign in with your organization email.')}
          </p>
          <div className="space-y-2.5">
            <label className="pf-field">
              <span>{tr('Work email')}</span>
              <input
                required
                className="pf-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="finance@suryakarya.co.id"
                autoComplete="email"
              />
            </label>

            <div className="pf-field">
              <label htmlFor="pf-login-password" className="pf-field-label">
                {tr('Password')}
              </label>
              <div className="pf-input-wrap">
                <input
                  id="pf-login-password"
                  required
                  className="pf-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr('Enter your password')}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="pf-input-toggle"
                  aria-label={
                    showPassword ? tr('Hide password') : tr('Show password')
                  }
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeOffIcon size={16} />
                  ) : (
                    <EyeIcon size={16} />
                  )}
                </button>
              </div>
            </div>

            <div>
              <button
                type="button"
                aria-expanded={showSlug}
                onClick={() => setShowSlug((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center text-xs font-medium text-ink-secondary transition-colors hover:text-accent sm:min-h-[24px]"
              >
                {showSlug
                  ? tr('− Hide workspace slug')
                  : slug.trim()
                    ? tr('Workspace slug: {0} (edit)', slug.trim())
                    : tr('+ Specify workspace slug (optional)')}
              </button>

              {showSlug ? (
                <div className="mt-1">
                  <input
                    aria-label={tr('Workspace slug (optional)')}
                    className="pf-input pf-mono text-sm"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder={tr('e.g. surya-manufaktur')}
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
                  <strong>{tr('Sign in failed')}</strong>
                  <p>{tr(formError)}</p>
                </div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="pf-btn pf-btn-obsidian w-full font-semibold"
            >
              <span>{busy ? tr('Signing in…') : tr('Sign in')}</span>
            </button>
          </div>
        </div>

        {canRegister ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-sm text-ink-secondary">
            <span>
              {isFirstRun ? tr('First-time setup?') : tr('New organization?')}
            </span>
            <Link
              href="/register"
              className="pf-link inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap font-semibold sm:min-h-0"
            >
              <span>
                {isFirstRun
                  ? tr('Create first workspace')
                  : tr('Create a workspace')}
              </span>
              <ChevronRightIcon size={14} />
            </Link>
          </div>
        ) : null}
      </form>
    </AccessFrame>
  );
}
