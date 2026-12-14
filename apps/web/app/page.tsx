'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { LAST_ORG_SLUG_KEY, useAuth } from '../lib/auth';
import { api, isTransientServerWakeupError } from '../lib/api';
import { BrandLogo } from '../components/brand-logo';
import { ThemeToggle } from '../components/theme-toggle';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  LayersMatchIcon,
  ShieldIcon,
} from '../components/icons';

function formatConnectionError(err: unknown, fallback: string): string {
  if (isTransientServerWakeupError(err)) {
    return 'The backend server is still waking up from an idle sleep (free-tier cold start). Wait a few seconds and click Try Live Demo again.';
  }
  if (err instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(err.message)) {
      return 'Could not reach the API server. Start the backend service and try again.';
    }
    return err.message;
  }
  return fallback;
}

type SpecimenKey = 'anomaly' | 'clean';

const MATCH_SPECIMENS: Record<
  SpecimenKey,
  {
    invoiceNo: string;
    vendor: string;
    poNo: string;
    poQty: string;
    poRate: string;
    grnNo: string;
    grnQty: string;
    grnNote: string;
    invQty: string;
    invRate: string;
    riskScore: number;
    verdictCode: string;
    verdictSummary: string;
    flagged: boolean;
  }
> = {
  anomaly: {
    invoiceNo: 'INV-2026-4109',
    vendor: 'PT Nusantara Cloud Systems',
    poNo: 'PO-2026-0142',
    poQty: '24 units',
    poRate: 'Rp 10.5M / u',
    grnNo: 'GRN-2026-0089',
    grnQty: '20 received',
    grnNote: '4 units short',
    invQty: '24 billed',
    invRate: 'Rp 12.0M / u',
    riskScore: 88,
    verdictCode: 'QTY_EXCEEDS_GRN · PRICE_VARIANCE',
    verdictSummary: 'Payment held · Rp 78.0M prevented',
    flagged: true,
  },
  clean: {
    invoiceNo: 'INV-2026-4092',
    vendor: 'PT Karya Logistik Mandiri',
    poNo: 'PO-2026-0138',
    poQty: '15 units',
    poRate: 'Rp 8.4M / u',
    grnNo: 'GRN-2026-0084',
    grnQty: '15 received',
    grnNote: 'Full delivery',
    invQty: '15 billed',
    invRate: 'Rp 8.4M / u',
    riskScore: 4,
    verdictCode: '3-WAY MATCHED',
    verdictSummary: 'Within tolerance · Rp 126.0M cleared',
    flagged: false,
  },
};

const RBAC_ROLES = [
  {
    key: 'ADMIN',
    label: 'Admin',
    scope:
      'Full tenant governance, user provisioning, budget ceilings, and audit observability.',
  },
  {
    key: 'FINANCE',
    label: 'Finance',
    scope:
      'Controls fiscal budgets, resolves 3-way invoice anomalies, and releases payable holds.',
  },
  {
    key: 'PROCUREMENT',
    label: 'Procurement',
    scope:
      'Runs vendor RFQs, compares supplier quotes, issues purchase orders, and logs receipts.',
  },
  {
    key: 'MANAGER',
    label: 'Manager',
    scope:
      'Reviews department purchase requests and authorizes budget-bound team purchase orders.',
  },
  {
    key: 'EMPLOYEE',
    label: 'Requester',
    scope:
      'Submits itemized purchase requests and tracks approval status through fulfillment.',
  },
] as const;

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
  const [showPassword, setShowPassword] = useState(false);
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [formError, setFormError] = useState('');
  const [demoError, setDemoError] = useState('');
  const [demoWakeup, setDemoWakeup] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const [specimenKey, setSpecimenKey] = useState<SpecimenKey>('anomaly');
  const [activeRole, setActiveRole] =
    useState<(typeof RBAC_ROLES)[number]['key']>('FINANCE');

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
    setDemoWakeup('');
    setFormError('');
    try {
      await startDemo('ADMIN', ({ attempt, maxAttempts }) => {
        setDemoWakeup(
          `Waking up demo server (attempt ${attempt}/${maxAttempts})… Free-tier containers sleep when idle and usually respond in 15–30 seconds.`,
        );
      });
      router.replace('/dashboard');
    } catch (err) {
      setDemoWakeup('');
      setDemoError(
        formatConnectionError(
          err,
          'Unable to launch the live demo sandbox right now.',
        ),
      );
    } finally {
      setDemoLoading(false);
      setDemoWakeup('');
    }
  }

  const canRegister = setup.data?.registrationEnabled !== false;
  const isFirstRun = !setup.isLoading && setup.data && !setup.data.initialized;
  const specimen = MATCH_SPECIMENS[specimenKey];
  const selectedRole =
    RBAC_ROLES.find((r) => r.key === activeRole) ?? RBAC_ROLES[0];

  return (
    <main className="pf-auth-backdrop px-4 py-4 sm:px-6 lg:px-8">
      {/* Mobile / Tablet Brand Bar (< 1024px) */}
      <div className="mx-auto mb-3.5 flex w-full max-w-[520px] items-center justify-between gap-3 lg:hidden">
        <BrandLogo size="md" showTagline={false} />
        <ThemeToggle compact />
      </div>

      <div className="pf-auth-frame pf-auth-frame-login">
        {/* LEFT SLAB: Matte Obsidian Architectural Instrumentation Stage */}
        <section
          className="pf-auth-stage order-2 mx-auto w-full max-w-[520px] lg:order-1 lg:max-w-none"
          aria-label="ProcureFlow control plane preview"
        >
          <div className="space-y-4">
            <div className="hidden items-center justify-between gap-3 lg:flex">
              <BrandLogo inverted size="md" showTagline={false} />
              <span className="pf-auth-stage-eyebrow">
                <span
                  className="pf-dot"
                  style={{ backgroundColor: 'var(--accent)' }}
                  aria-hidden="true"
                />
                Source-to-Pay Control
              </span>
            </div>

            <div className="space-y-2">
              <div className="pf-auth-stage-eyebrow lg:hidden">
                <span
                  className="pf-dot"
                  style={{ backgroundColor: 'var(--accent)' }}
                  aria-hidden="true"
                />
                3-Way Match Engine
              </div>
              <h2 className="pf-auth-stage-headline">
                Verify every rupiah before disbursement.
              </h2>
              <p className="max-w-[52ch] text-sm text-ink-darkMuted">
                Reconcile Purchase Orders, Goods Receipts, and Supplier Invoices
                automatically across departments, budgets, and approval roles.
              </p>
            </div>
          </div>

          {/* Interactive 3-Way Reconciliation Specimen */}
          <div className="pf-auth-specimen space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="pf-mono text-xs font-semibold text-ink-dark">
                  {specimen.invoiceNo}
                </div>
                <div className="truncate text-xs text-ink-darkMuted">
                  {specimen.vendor}
                </div>
              </div>

              <div
                className="pf-dark-seg"
                role="tablist"
                aria-label="Inspect 3-way match audit scenario"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={specimenKey === 'anomaly'}
                  onClick={() => setSpecimenKey('anomaly')}
                  className={`pf-dark-seg-btn ${
                    specimenKey === 'anomaly' ? 'is-active' : ''
                  }`}
                >
                  Anomaly Hold
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={specimenKey === 'clean'}
                  onClick={() => setSpecimenKey('clean')}
                  className={`pf-dark-seg-btn ${
                    specimenKey === 'clean' ? 'is-active' : ''
                  }`}
                >
                  Clean Match
                </button>
              </div>
            </div>

            <div className="pf-auth-spec-grid">
              <div className="pf-auth-spec-cell flex items-baseline justify-between gap-2 sm:block">
                <div className="pf-mono text-xs text-ink-darkMuted">
                  01 · PO
                </div>
                <div className="text-right sm:mt-1 sm:text-left">
                  <div className="pf-num text-sm font-semibold text-ink-dark">
                    {specimen.poQty}
                  </div>
                  <div className="pf-num mt-0.5 text-xs text-ink-darkMuted">
                    {specimen.poRate}
                  </div>
                </div>
              </div>

              <div className="pf-auth-spec-cell flex items-baseline justify-between gap-2 sm:block">
                <div className="pf-mono text-xs text-ink-darkMuted">
                  02 · GRN
                </div>
                <div className="text-right sm:mt-1 sm:text-left">
                  <div className="pf-num text-sm font-semibold text-ink-dark">
                    {specimen.grnQty}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-darkMuted">
                    {specimen.grnNote}
                  </div>
                </div>
              </div>

              <div
                className={`pf-auth-spec-cell flex items-baseline justify-between gap-2 sm:block ${
                  specimen.flagged ? 'is-alert' : ''
                }`}
              >
                <div className="pf-mono text-xs text-ink-darkMuted">
                  03 · INV
                </div>
                <div className="text-right sm:mt-1 sm:text-left">
                  <div className="pf-num text-sm font-semibold text-ink-dark">
                    {specimen.invQty}
                  </div>
                  <div
                    className="pf-num mt-0.5 text-xs font-medium"
                    style={{
                      color: specimen.flagged
                        ? 'var(--danger-on-dark)'
                        : 'var(--success-on-dark)',
                    }}
                  >
                    {specimen.invRate}
                  </div>
                </div>
              </div>
            </div>

            {/* Quantix Dot-Track Risk Gauge & Verdict Row */}
            <div className="pf-dark-divider-top flex flex-wrap items-center justify-between gap-2 pt-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: specimen.flagged
                      ? 'oklch(0.618 0.195 14 / 0.22)'
                      : 'oklch(0.745 0.145 150 / 0.20)',
                    color: specimen.flagged
                      ? 'var(--danger-on-dark)'
                      : 'var(--success-on-dark)',
                  }}
                  aria-hidden="true"
                >
                  {specimen.flagged ? (
                    <AlertTriangleIcon size={12} />
                  ) : (
                    <CheckIcon size={12} />
                  )}
                </span>
                <div className="min-w-0">
                  <div
                    className="pf-mono truncate text-xs font-semibold"
                    style={{
                      color: specimen.flagged
                        ? 'var(--danger-on-dark)'
                        : 'var(--success-on-dark)',
                    }}
                  >
                    {specimen.verdictCode}
                  </div>
                  <div className="pf-num truncate text-xs text-ink-darkMuted">
                    {specimen.verdictSummary}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="pf-dot-track" aria-hidden="true">
                  <span className="pf-dot-track-line">
                    <span
                      className="pf-dot-track-fill"
                      style={{
                        width: `${specimen.riskScore}%`,
                        backgroundColor: specimen.flagged
                          ? 'var(--accent)'
                          : 'var(--success-on-dark)',
                      }}
                    />
                    <span
                      className="pf-dot-track-knob"
                      style={{
                        left: `${specimen.riskScore}%`,
                        backgroundColor: specimen.flagged
                          ? 'var(--accent)'
                          : 'var(--success-on-dark)',
                      }}
                    />
                  </span>
                </span>
                <span className="pf-mono text-xs font-semibold text-ink-dark">
                  {specimen.riskScore}/100
                </span>
              </div>
            </div>
          </div>

          {/* Interactive 5-Role RBAC Governance Scope Explorer */}
          <div className="pf-dark-divider-top space-y-2.5 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="pf-auth-stage-eyebrow">
                <ShieldIcon size={13} />
                <span>5-Role RBAC Separation of Duties</span>
              </span>
              <span className="pf-mono text-xs text-ink-darkMuted">
                Demo ready
              </span>
            </div>

            <div
              className="flex flex-wrap gap-1.5"
              role="tablist"
              aria-label="Inspect role permissions"
            >
              {RBAC_ROLES.map((item) => {
                const isActive = item.key === activeRole;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveRole(item.key)}
                    className={`pf-auth-role-chip ${
                      isActive ? 'is-active' : ''
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <p className="min-h-[38px] text-xs leading-relaxed text-ink-darkMuted">
              <strong className="font-semibold text-ink-dark">
                {selectedRole.label}:
              </strong>{' '}
              {selectedRole.scope}
            </p>
          </div>
        </section>

        {/* RIGHT SLAB: Crisp Operational Auth Desk */}
        <form
          onSubmit={submit}
          className="pf-auth-card order-1 mx-auto w-full max-w-[520px] lg:order-2 lg:max-w-none"
        >
          <div>
            <div className="hidden items-center justify-between gap-3 pb-3 lg:flex">
              <span className="pf-label">Workspace access</span>
              <ThemeToggle compact />
            </div>

            <div>
              <h1 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                Open your workspace
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Sign in with your organization account or open the 5-role demo
                sandbox.
              </p>
            </div>

            {/* One-Click Sandbox Module */}
            <div className="pf-auth-demo-well mt-4">
              <button
                type="button"
                disabled={busy || demoLoading}
                onClick={launchDemo}
                className="pf-btn pf-btn-primary w-full justify-between px-4 text-sm font-semibold"
              >
                <span className="flex items-center gap-2">
                  <LayersMatchIcon size={15} />
                  <span>
                    {demoWakeup
                      ? 'Waking demo server…'
                      : demoLoading
                        ? 'Opening demo sandbox…'
                        : 'Try Live Demo (One-Click)'}
                  </span>
                </span>
                {demoLoading ? (
                  <span className="pf-spinner shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRightIcon size={15} />
                )}
              </button>
              <p className="mt-1.5 text-xs text-ink-tertiary">
                Preloaded procurement ledger with 5 RBAC roles · No signup
                required
              </p>

              {demoWakeup ? (
                <div
                  className="pf-notice pf-notice-info mt-2.5"
                  role="status"
                  aria-live="polite"
                >
                  <span className="pf-spinner mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <strong>Starting demo environment</strong>
                    <p>{demoWakeup}</p>
                  </div>
                </div>
              ) : null}

              {demoError ? (
                <div className="pf-notice pf-notice-error mt-2.5" role="alert">
                  <AlertTriangleIcon
                    size={15}
                    className="mt-0.5 shrink-0 text-danger"
                  />
                  <div className="min-w-0 flex-1">
                    <strong>Demo sandbox unavailable</strong>
                    <p>{demoError}</p>
                    <button
                      type="button"
                      onClick={launchDemo}
                      disabled={demoLoading}
                      className="pf-link mt-1.5 inline-flex items-center gap-1 text-xs font-semibold"
                    >
                      <span>Retry Live Demo</span>
                      <ChevronRightIcon size={12} />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="my-3.5 flex items-center gap-3">
              <div className="h-px flex-1 bg-line" />
              <span className="pf-mono text-xs text-ink-tertiary">
                or sign in with email
              </span>
              <div className="h-px flex-1 bg-line" />
            </div>

            <div className="space-y-2.5">
              <label className="pf-field">
                <span>Work email</span>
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
                  Password
                </label>
                <div className="pf-input-wrap">
                  <input
                    id="pf-login-password"
                    required
                    className="pf-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="pf-input-toggle"
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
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
          </div>

          {canRegister ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-sm text-ink-secondary">
              <span>
                {isFirstRun ? 'First-time setup?' : 'New organization?'}
              </span>
              <Link
                href="/register"
                className="pf-link inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap font-semibold sm:min-h-0"
              >
                <span>
                  {isFirstRun
                    ? 'Create first workspace'
                    : 'Create a workspace'}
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
