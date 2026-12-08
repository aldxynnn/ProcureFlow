'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { LAST_ORG_SLUG_KEY, useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { BrandLogo } from '../components/brand-logo';
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  PlayBoltIcon,
  ShieldIcon,
} from '../components/icons';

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
  const [error, setError] = useState('');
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
    setError('');

    try {
      await login(email.trim(), password, slug.trim() || undefined);
      router.replace('/dashboard');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in to the workspace.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function launchDemo() {
    if (busy || demoLoading) return;
    setDemoLoading(true);
    setError('');
    try {
      await startDemo('ADMIN');
      router.replace('/dashboard');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to launch live demo workspace.',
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
        <div className="mb-4 flex justify-center">
          <BrandLogo size="md" showTagline={false} />
        </div>

        <form onSubmit={submit} className="pf-auth-card">
          <div className="text-center">
            <h1 className="text-[20px] font-semibold leading-[1.25] tracking-[-0.025em] text-[#0F172A]">
              Open your workspace
            </h1>
            <p className="mt-1 text-[12.5px] text-[#64748B]">
              Sign in to ProcureFlow or launch an instant sandbox
            </p>
          </div>

          <div className="mt-4">
            <button
              type="button"
              disabled={busy || demoLoading}
              onClick={launchDemo}
              className="pf-btn pf-btn-primary h-[40px] w-full justify-between px-3.5 text-[13px] font-semibold"
            >
              <span className="flex items-center gap-2">
                <PlayBoltIcon size={14} className="text-[#DBEAFE]" />
                <span>
                  {demoLoading
                    ? 'Provisioning demo sandbox…'
                    : 'Try Live Demo (One-Click)'}
                </span>
              </span>
              <ArrowUpRightIcon size={14} />
            </button>
            <p className="mt-1.5 text-center text-[11.5px] text-[#64748B]">
              Instant 5-role sandbox · No signup required
            </p>
          </div>

          <div className="my-3.5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E2E8F0]" />
            <span className="text-[11px] font-medium text-[#64748B]">
              or continue with email
            </span>
            <div className="h-px flex-1 bg-[#E2E8F0]" />
          </div>

          <div className="space-y-2.5">
            <label className="pf-field !gap-1">
              <span>Email</span>
              <input
                required
                className="pf-input h-[38px] py-0"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
              />
            </label>

            <label className="pf-field !gap-1">
              <span>Password</span>
              <input
                required
                className="pf-input h-[38px] py-0"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
              />
            </label>

            <div>
              <button
                type="button"
                aria-expanded={showSlug}
                onClick={() => setShowSlug((prev) => !prev)}
                className="inline-flex items-center text-[11.5px] font-medium text-[#64748B] transition-colors hover:text-[#2563EB]"
              >
                {showSlug
                  ? '− Hide workspace slug'
                  : slug.trim()
                    ? `Workspace slug: ${slug.trim()} (edit)`
                    : '+ Specify workspace slug (optional)'}
              </button>

              {showSlug ? (
                <div className="mt-1.5">
                  <input
                    aria-label="Workspace slug (optional)"
                    className="pf-input pf-mono h-[36px] py-0 text-[12.5px]"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="e.g. acme-corp"
                    autoComplete="organization"
                  />
                </div>
              ) : null}
            </div>

            {error ? (
              <div className="pf-notice pf-notice-error !px-3 !py-2.5" role="alert">
                <AlertTriangleIcon
                  size={15}
                  className="mt-0.5 shrink-0 text-[#DC2626]"
                />
                <div>
                  <strong>Sign in failed</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="flex h-[38px] w-full items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-4 text-[13px] font-semibold text-[#0F172A] transition-colors hover:border-[#93C5FD] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-50"
            >
              <span>{busy ? 'Signing in…' : 'Sign in'}</span>
            </button>
          </div>

          {canRegister ? (
            <div className="mt-4 flex items-center justify-center gap-1.5 border-t border-[#EEF2F6] pt-3.5 text-[12.5px] text-[#64748B]">
              <span>
                {isFirstRun ? 'First-time setup?' : 'New to ProcureFlow?'}
              </span>
              <Link
                href="/register"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                <span>
                  {isFirstRun ? 'Create first workspace' : 'Create a workspace'}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : null}
        </form>

        <div className="mt-3.5 flex items-center justify-center gap-1.5 text-[11px] text-[#94A3B8]">
          <ShieldIcon size={12} className="text-[#64748B]" />
          <span>Tenant-isolated sessions · ProcureFlow v2.0</span>
        </div>
      </div>
    </main>
  );
}
