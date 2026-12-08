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
  CheckIcon,
  PlayBoltIcon,
  ShieldIcon,
} from '../components/icons';

const trustHighlights = [
  'Row-locked departmental budgets',
  '5-role RBAC & segregation of duties',
  'Gemini 4 AI OCR & Audit Copilot',
];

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
    <main className="pf-auth-backdrop flex flex-col justify-between">
      {/* Quiet Top Bar */}
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 px-5 pt-6 sm:px-8 sm:pt-7">
        <BrandLogo showTagline={false} />
        <div className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-white/90 px-3 py-1 text-[11.5px] font-medium text-[#475569] shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
          <span className="hidden sm:inline">Enterprise Source-to-Pay ·</span>
          <span>v2.0</span>
        </div>
      </header>

      {/* Main Centered Two-Column Entry */}
      <div className="mx-auto my-auto grid w-full max-w-[1120px] grid-cols-1 items-center gap-10 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,440px)] lg:gap-16 lg:py-10">
        {/* Left: Airy Product Clarity & Light 3-Way Match Preview */}
        <section className="order-2 lg:order-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[11.5px] font-semibold text-[#1D4ED8]">
            <span>Source-to-Pay &amp; AI 3-Way Match</span>
          </div>

          <h1 className="mt-4 max-w-[16ch] text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#0F172A] sm:text-[40px]">
            Procurement control,{' '}
            <span className="text-[#2563EB]">built for clarity.</span>
          </h1>

          <p className="mt-3.5 max-w-[46ch] text-[14.5px] leading-[1.6] text-[#475569]">
            Enforce row-locked departmental budgets, segregation-of-duties
            approvals, and automated PO ↔ GRN ↔ Invoice 3-way matching before
            funds leave the business.
          </p>

          {/* Bright Light 3-Way Match Verification Preview Card */}
          <div className="mt-7 overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-[0_12px_32px_-16px_rgba(15,23,42,0.1)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
              <div>
                <div className="text-[11px] font-medium text-[#64748B]">
                  Live 3-Way Match Preview
                </div>
                <div className="pf-mono mt-0.5 text-[12.5px] font-semibold text-[#0F172A]">
                  PO-2026-1003 ↔ GRN-2026-503 ↔ INV-2026-4103
                </div>
              </div>
              <span className="pf-badge pf-badge-danger">
                <span className="pf-badge-dot" aria-hidden="true" />
                MISMATCH · 100/100
              </span>
            </div>

            <div className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-3 rounded-[9px] border border-[#EEF2F6] bg-[#F8FAFC] px-3.5 py-2.5 text-[12px]">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangleIcon
                    size={14}
                    className="shrink-0 text-[#DC2626]"
                  />
                  <span className="pf-mono truncate font-medium text-[#0F172A]">
                    QTY_EXCEEDS_GRN
                  </span>
                </div>
                <span className="pf-num shrink-0 font-semibold text-[#DC2626]">
                  +Rp 76.000.000
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[9px] border border-[#EEF2F6] bg-[#F8FAFC] px-3.5 py-2.5 text-[12px]">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangleIcon
                    size={14}
                    className="shrink-0 text-[#B45309]"
                  />
                  <span className="pf-mono truncate font-medium text-[#0F172A]">
                    UNIT_PRICE_CRITICAL (+8.0%)
                  </span>
                </div>
                <span className="pf-num shrink-0 font-semibold text-[#DC2626]">
                  +Rp 15.200.000
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F5F9FF] px-5 py-3 text-[12.5px]">
              <span className="font-medium text-[#475569]">
                Prevented overbilling
              </span>
              <span className="pf-num font-semibold text-[#1D4ED8]">
                Rp 91.200.000 blocked
              </span>
            </div>
          </div>

          {/* Quiet Capability Strip */}
          <ul className="mt-6 grid gap-2.5 text-[12.5px] text-[#475569] sm:grid-cols-3">
            {trustHighlights.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
                  <CheckIcon size={11} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Right: Clean Commercial Auth Card */}
        <section className="order-1 lg:order-2">
          <form onSubmit={submit} className="pf-auth-card">
            <div>
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#2563EB]">
                Workspace access
              </div>
              <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.025em] text-[#0F172A]">
                Open your workspace
              </h2>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-[#475569]">
                Explore the live enterprise sandbox or sign in with your
                organization credentials.
              </p>
            </div>

            {/* Primary Evaluator Entry: Instant Live Demo */}
            <div className="mt-5 rounded-[12px] border border-[#BFDBFE] bg-[#F5F9FF] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#1D4ED8]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                  Instant live sandbox
                </span>
                <span className="text-[11px] font-medium text-[#475569]">
                  5 RBAC roles · Zero signup
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-[1.45] text-[#475569]">
                Pre-loaded with purchase orders, goods receipts, anomaly
                invoices, and AI OCR sample PDFs.
              </p>
              <button
                type="button"
                disabled={busy || demoLoading}
                onClick={launchDemo}
                className="pf-btn pf-btn-primary mt-3 h-[40px] w-full justify-between px-4 text-[13px]"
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
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E2E8F0]" />
              <span className="text-[11.5px] text-[#64748B]">
                or sign in with credentials
              </span>
              <div className="h-px flex-1 bg-[#E2E8F0]" />
            </div>

            <div className="space-y-3.5">
              <label className="pf-field">
                <span>Email</span>
                <input
                  required
                  className="pf-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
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
                  placeholder="Your password"
                  autoComplete="current-password"
                />
              </label>

              <label className="pf-field">
                <span>Workspace slug (optional)</span>
                <input
                  className="pf-input"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="e.g. acme-corp (optional)"
                  autoComplete="organization"
                />
              </label>

              {error ? (
                <div className="pf-notice pf-notice-error" role="alert">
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
                className="flex h-[40px] w-full items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-[#F8FAFC] px-4 text-[13px] font-semibold text-[#0F172A] transition-colors hover:border-[#93C5FD] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-50"
              >
                <span>
                  {busy ? 'Opening workspace…' : 'Continue to workspace'}
                </span>
              </button>
            </div>

            {canRegister ? (
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#EEF2F6] pt-4 text-[12.5px]">
                <span className="text-[#475569]">
                  {isFirstRun
                    ? 'First-time deployment?'
                    : 'Need an isolated tenant?'}
                </span>
                <Link
                  href="/register"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                >
                  <span>
                    {isFirstRun
                      ? 'Create first workspace'
                      : 'Create a workspace'}
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            ) : null}

            <div className="mt-4 flex items-center justify-between text-[11px] text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldIcon size={12} className="text-[#2563EB]" />
                <span>Tenant-isolated session</span>
              </span>
              <span>ProcureFlow v2.0</span>
            </div>
          </form>
        </section>
      </div>

      {/* Quiet Footer */}
      <footer className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-2 px-5 pb-6 text-[11.5px] text-[#64748B] sm:px-8">
        <span>Multi-tenant PostgreSQL row locks · Signed JWT RBAC</span>
        <span className="pf-mono">Gemini 4 AI OCR &amp; Copilot</span>
      </footer>
    </main>
  );
}
