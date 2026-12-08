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

const stages = [
  { step: '01', label: 'Request' },
  { step: '02', label: 'Approve' },
  { step: '03', label: 'Source' },
  { step: '04', label: 'Commit PO' },
  { step: '05', label: '3-Way Match' },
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
    <main className="pf-login-shell">
      <section className="pf-login-visual">
        <div>
          <BrandLogo inverted />
        </div>

        <div className="my-auto py-8">
          <div className="inline-flex items-center gap-2 rounded-[5px] border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            <span>Enterprise Source-to-Pay Control Plane</span>
          </div>

          <h1 className="mt-5 max-w-[16ch] text-[36px] font-semibold leading-[1.12] tracking-[-0.03em] text-white">
            Source-to-pay control,{' '}
            <span className="text-[#34D399]">reconciled to the line item.</span>
          </h1>

          <p className="mt-4 max-w-[48ch] text-[14px] leading-[1.6] text-zinc-400">
            Enforce row-locked departmental budgets, segregation-of-duties
            approvals, and automated PO ↔ GRN ↔ Invoice 3-way match auditing
            before disbursement.
          </p>

          {/* 5-Stage Control Chain */}
          <div className="mt-8 grid grid-cols-5 gap-2">
            {stages.map((stage) => (
              <div
                key={stage.step}
                className="rounded-[7px] border border-white/10 bg-white/[0.03] px-3 py-2.5"
              >
                <div className="pf-mono text-[10px] font-semibold text-[#34D399]">
                  {stage.step}
                </div>
                <div className="mt-1 text-[12px] font-medium text-zinc-100">
                  {stage.label}
                </div>
              </div>
            ))}
          </div>

          {/* Authentic Live Ledger Reconciliation Preview */}
          <div className="mt-6 rounded-[10px] border border-white/10 bg-[#181B20] p-4">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-medium text-zinc-400">
                  Live 3-Way Match Verification Sample
                </div>
                <div className="pf-mono mt-0.5 text-[12.5px] font-semibold text-white">
                  PO-2026-1003 ↔ GRN-2026-503 ↔ INV-2026-4103
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-red-400/30 bg-red-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-red-300">
                <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                MISMATCH · 100/100
              </span>
            </div>

            <div className="mt-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2 rounded-[6px] border border-white/5 bg-white/[0.025] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangleIcon
                    size={13}
                    className="shrink-0 text-red-400"
                  />
                  <span className="pf-mono truncate text-[11px] text-zinc-200">
                    QTY_EXCEEDS_GRN
                  </span>
                </div>
                <span className="pf-num shrink-0 font-medium text-red-300">
                  +Rp 76.000.000
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-[6px] border border-white/5 bg-white/[0.025] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangleIcon
                    size={13}
                    className="shrink-0 text-amber-400"
                  />
                  <span className="pf-mono truncate text-[11px] text-zinc-200">
                    UNIT_PRICE_CRITICAL (+8.0%)
                  </span>
                </div>
                <span className="pf-num shrink-0 font-medium text-red-300">
                  +Rp 15.200.000
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-[12px]">
              <span className="text-zinc-400">Prevented overbilling</span>
              <span className="pf-num font-semibold text-[#34D399]">
                Rp 91.200.000 blocked
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-4 text-[11.5px] text-zinc-400">
          <span>Multi-tenant PostgreSQL row locks · RBAC</span>
          <span className="pf-mono text-zinc-500">Gemini 4 AI OCR &amp; Copilot</span>
        </div>
      </section>

      <section className="pf-login-panel">
        <div className="pf-login-panel-inner">
          <div className="mb-6 lg:hidden">
            <BrandLogo />
          </div>

          <form onSubmit={submit} className="pf-login-card">
            <div>
              <div className="text-[11.5px] font-medium text-[#6E737A]">
                Workspace access
              </div>
              <h2 className="mt-1 text-[21px] font-semibold tracking-[-0.025em] text-[#111315]">
                Open your workspace
              </h2>
              <p className="mt-1.5 text-[13px] leading-[1.5] text-[#4A4F55]">
                Launch the pre-seeded enterprise sandbox or sign in with your
                organization credentials.
              </p>
            </div>

            <div className="mt-5 rounded-[9px] border border-[#D3E8DF] bg-[#F5FBF8] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#086646]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  Instant evaluator sandbox
                </span>
                <span className="text-[11px] text-[#4A4F55]">5 RBAC roles</span>
              </div>
              <p className="mt-1 text-[12px] leading-[1.45] text-[#4A4F55]">
                Zero signup. Pre-loaded with POs, goods receipts, anomaly
                invoices, and AI OCR sample PDFs.
              </p>
              <button
                type="button"
                disabled={busy || demoLoading}
                onClick={launchDemo}
                className="pf-btn pf-btn-primary mt-3 h-[38px] w-full justify-between px-3.5 text-[13px]"
              >
                <span className="flex items-center gap-2">
                  <PlayBoltIcon size={14} className="text-[#34D399]" />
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
              <div className="h-px flex-1 bg-[#EFEFEA]" />
              <span className="text-[11.5px] text-[#6E737A]">
                Or sign in with workspace credentials
              </span>
              <div className="h-px flex-1 bg-[#EFEFEA]" />
            </div>

            <div className="space-y-3.5">
              <label className="pf-field">
                <span>Workspace slug (optional)</span>
                <input
                  className="pf-input"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="Optional if your email belongs to one workspace"
                  autoComplete="organization"
                />
              </label>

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

              {error ? (
                <div className="pf-notice pf-notice-error" role="alert">
                  <AlertTriangleIcon
                    size={15}
                    className="mt-0.5 shrink-0 text-[#B42318]"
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
                className="pf-btn pf-btn-primary h-[38px] w-full text-[13px]"
              >
                <span>
                  {busy ? 'Opening workspace…' : 'Continue to workspace'}
                </span>
              </button>
            </div>

            {canRegister ? (
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#EFEFEA] pt-4 text-[12.5px]">
                <span className="text-[#4A4F55]">
                  {isFirstRun
                    ? 'First-time deployment?'
                    : 'Need an isolated tenant?'}
                </span>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1 font-semibold text-[#111315] hover:text-[#086646]"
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

            <div className="mt-4 flex items-center justify-between text-[11px] text-[#6E737A]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldIcon size={12} />
                <span>Tenant-isolated session</span>
              </span>
              <span>ProcureFlow v2.0</span>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
