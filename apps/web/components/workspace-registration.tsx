'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
} from './icons';
import { BrandLogo } from './brand-logo';
import { ThemeToggle } from './theme-toggle';

function deriveSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function deriveDepartmentCode(value: string): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9\s]/g, '');
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 6);
  }
  return cleaned.replace(/\s+/g, '').toUpperCase().slice(0, 4);
}

export function WorkspaceRegistration() {
  const router = useRouter();
  const { user, loading, registerWorkspace } = useAuth();

  const [organizationName, setOrganizationName] = useState('');
  const [organizationSlug, setOrganizationSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);

  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [departmentName, setDepartmentName] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [deptCodeTouched, setDeptCodeTouched] = useState(false);

  const [includeSampleData, setIncludeSampleData] = useState(false);

  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [error, setError] = useState('');
  const [apiWarning, setApiWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    initialized: boolean;
    registrationEnabled: boolean;
  }>({ initialized: true, registrationEnabled: true });

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim());
  const slugValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(organizationSlug.trim());
  const departmentCodeValid = /^[A-Za-z0-9_-]{2,12}$/.test(
    departmentCode.trim(),
  );
  const passwordValid = adminPassword.length >= 8;

  const orgReady = organizationName.trim().length >= 2 && slugValid;
  const adminReady = adminName.trim().length >= 2 && emailValid && passwordValid;
  const deptReady = departmentName.trim().length >= 2 && departmentCodeValid;

  const completedSections =
    Number(orgReady) + Number(adminReady) + Number(deptReady);
  const completionPct = Math.round((completedSections / 3) * 100);

  const valid = useMemo(
    () => Boolean(orgReady && adminReady && deptReady),
    [orgReady, adminReady, deptReady],
  );

  useEffect(() => {
    let active = true;
    api
      .setupStatus()
      .then((value) => {
        if (!active) return;
        setStatus(value);
        setApiWarning('');
      })
      .catch(() => {
        if (!active) return;
        setApiWarning(
          'API server is currently unreachable. You can fill out the fields and submit once it is online.',
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard');
    }
  }, [loading, user, router]);

  if (user) {
    return null;
  }

  if (status.initialized && !status.registrationEnabled) {
    return (
      <main className="pf-auth-backdrop px-4 py-4 sm:px-6">
        <div className="mx-auto w-full max-w-[440px]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center">
              <BrandLogo size="md" showTagline={false} />
            </Link>
            <ThemeToggle compact />
          </div>
          <div className="pf-auth-card">
            <div className="pf-eyebrow">Registration closed</div>
            <h1 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
              This workspace is invite-only.
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">
              Public workspace creation has been disabled by the administrator.
              Sign in with an existing organization account to continue.
            </p>
            <Link href="/" className="pf-btn pf-btn-primary mt-5 w-full">
              Go to sign in
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isFirstRun = !status.initialized;
  const previewOrg = organizationName.trim() || 'PT Surya Karya Manufaktur';
  const previewSlug = organizationSlug.trim() || 'surya-manufaktur';
  const previewAdmin = adminName.trim() || 'Ratna Wijaya';
  const previewEmail = adminEmail.trim() || 'ratna@suryakarya.co.id';
  const previewDept = departmentName.trim() || 'Finance & Procurement';
  const previewDeptCode = departmentCode.trim() || 'FIN';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmittedAttempt(true);
    if (!valid || busy) {
      if (!valid) {
        setError(
          'Complete all required fields: organization, valid email, department code (2–12 chars), and a password of at least 8 characters.',
        );
      }
      return;
    }

    setBusy(true);
    setError('');

    const slug = organizationSlug.trim().toLowerCase();
    const email = adminEmail.trim().toLowerCase();

    try {
      await registerWorkspace({
        organizationName: organizationName.trim(),
        organizationSlug: slug,
        adminName: adminName.trim(),
        adminEmail: email,
        adminPassword,
        departmentName: departmentName.trim(),
        departmentCode: departmentCode.trim().toUpperCase(),
        includeSampleData,
      });

      router.replace('/dashboard');
    } catch (cause) {
      const msg =
        cause instanceof Error ? cause.message : 'Workspace creation failed';
      setError(
        /failed to fetch|networkerror/i.test(msg)
          ? 'Could not reach the API server. Start the backend service and try again.'
          : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pf-auth-backdrop px-4 py-3 sm:px-6 lg:px-8">
      {/* Mobile / Tablet Brand Bar (< 1024px) */}
      <div className="mx-auto mb-3 flex w-full max-w-[620px] items-center justify-between gap-3 lg:hidden">
        <Link href="/" className="inline-flex items-center">
          <BrandLogo size="sm" showTagline={false} />
        </Link>
        <ThemeToggle compact />
      </div>

      <div className="pf-auth-frame pf-auth-frame-register">
        {/* LEFT SLAB: Matte Obsidian Live Provisioning Blueprint */}
        <aside
          className="pf-auth-stage order-2 mx-auto w-full max-w-[620px] lg:order-1 lg:max-w-none"
          aria-label="Live workspace provisioning preview"
        >
          <div className="space-y-5">
            <div className="space-y-4">
              <div className="hidden items-center justify-between gap-3 lg:flex">
                <Link href="/" className="inline-flex items-center">
                  <BrandLogo inverted size="sm" showTagline={false} />
                </Link>
                <span className="pf-auth-stage-eyebrow">
                  <span
                    className="pf-dot"
                    style={{ backgroundColor: 'var(--accent)' }}
                    aria-hidden="true"
                  />
                  Provisioning
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="pf-auth-stage-headline">
                  {isFirstRun
                    ? 'Initialize your procurement ledger.'
                    : 'Launch an isolated tenant workspace.'}
                </h2>
                <p className="text-sm text-ink-darkMuted">
                  Each organization gets its own database scope, approval chain,
                  and 3-way match audit trail.
                </p>
              </div>
            </div>

            {/* Live Reactive Tenant Specification Card */}
            <div className="pf-auth-specimen space-y-2.5">
            <div className="pf-dark-divider-bottom flex items-center justify-between gap-2 pb-2.5">
              <span className="pf-mono text-xs font-semibold uppercase tracking-[0.05em] text-ink-darkMuted">
                Live tenant blueprint
              </span>
              <span
                className="pf-mono text-xs font-semibold"
                style={{
                  color:
                    completedSections === 3
                      ? 'var(--success-on-dark)'
                      : 'var(--ink-on-dark)',
                }}
              >
                {completedSections}/3 ready
              </span>
            </div>

            <div>
              <div className="pf-blueprint-row">
                <div className="min-w-0">
                  <div className="pf-mono text-xs text-ink-darkMuted">
                    01 · Organization
                  </div>
                  <div
                    className={`mt-0.5 truncate text-sm font-medium ${
                      organizationName.trim()
                        ? 'text-ink-dark'
                        : 'text-ink-darkMuted'
                    }`}
                  >
                    {previewOrg}
                  </div>
                  <div className="pf-mono truncate text-xs text-ink-darkMuted">
                    /{previewSlug}
                  </div>
                </div>
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: orgReady
                      ? 'oklch(0.745 0.145 150 / 0.22)'
                      : 'oklch(1 0 0 / 0.08)',
                    color: orgReady
                      ? 'var(--success-on-dark)'
                      : 'var(--ink-on-dark-muted)',
                  }}
                  aria-label={
                    orgReady ? 'Organization ready' : 'Organization incomplete'
                  }
                >
                  <CheckIcon size={12} />
                </span>
              </div>

              <div className="pf-blueprint-row">
                <div className="min-w-0">
                  <div className="pf-mono text-xs text-ink-darkMuted">
                    02 · Administrator
                  </div>
                  <div
                    className={`mt-0.5 truncate text-sm font-medium ${
                      adminName.trim() ? 'text-ink-dark' : 'text-ink-darkMuted'
                    }`}
                  >
                    {previewAdmin}
                  </div>
                  <div className="truncate text-xs text-ink-darkMuted">
                    {previewEmail}
                  </div>
                </div>
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: adminReady
                      ? 'oklch(0.745 0.145 150 / 0.22)'
                      : 'oklch(1 0 0 / 0.08)',
                    color: adminReady
                      ? 'var(--success-on-dark)'
                      : 'var(--ink-on-dark-muted)',
                  }}
                  aria-label={
                    adminReady
                      ? 'Administrator ready'
                      : 'Administrator incomplete'
                  }
                >
                  <CheckIcon size={12} />
                </span>
              </div>

              <div className="pf-blueprint-row">
                <div className="min-w-0">
                  <div className="pf-mono text-xs text-ink-darkMuted">
                    03 · Cost center
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="pf-dark-code-pill">
                      {previewDeptCode}
                    </span>
                    <span
                      className={`truncate text-sm font-medium ${
                        departmentName.trim()
                          ? 'text-ink-dark'
                          : 'text-ink-darkMuted'
                      }`}
                    >
                      {previewDept}
                    </span>
                  </div>
                </div>
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: deptReady
                      ? 'oklch(0.745 0.145 150 / 0.22)'
                      : 'oklch(1 0 0 / 0.08)',
                    color: deptReady
                      ? 'var(--success-on-dark)'
                      : 'var(--ink-on-dark-muted)',
                  }}
                  aria-label={
                    deptReady ? 'Department ready' : 'Department incomplete'
                  }
                >
                  <CheckIcon size={12} />
                </span>
              </div>
            </div>

            {/* Readiness Dot-Track + Dataset Mode Strip */}
            <div className="pf-dark-divider-top flex flex-wrap items-center justify-between gap-2 pt-2.5">
              <span className="pf-mono text-xs text-ink-darkMuted">
                {includeSampleData
                  ? 'Seed: 5-role starter data'
                  : 'Seed: Clean ledger'}
              </span>

              <div className="flex shrink-0 items-center gap-2">
                <span className="pf-dot-track" aria-hidden="true">
                  <span className="pf-dot-track-line">
                    <span
                      className="pf-dot-track-fill"
                      style={{
                        width: `${completionPct}%`,
                        backgroundColor:
                          completedSections === 3
                            ? 'var(--success-on-dark)'
                            : 'var(--accent)',
                      }}
                    />
                    <span
                      className="pf-dot-track-knob"
                      style={{
                        left: `${completionPct}%`,
                        backgroundColor:
                          completedSections === 3
                            ? 'var(--success-on-dark)'
                            : 'var(--accent)',
                      }}
                    />
                  </span>
                </span>
                <span className="pf-mono text-xs font-semibold text-ink-dark">
                  {completionPct}%
                </span>
              </div>
            </div>
          </div>
          </div>

          <div className="pf-dark-divider-top flex items-center gap-2 pt-3 text-xs text-ink-darkMuted">
            <LockIcon size={14} className="shrink-0 text-ink-dark" />
            <span>
              Strict tenant isolation · 5-role RBAC · Immutable audit log
            </span>
          </div>
        </aside>

        {/* RIGHT SLAB: Structured Workspace Setup Desk */}
        <form
          className="pf-auth-card order-1 mx-auto w-full max-w-[620px] lg:order-2 lg:max-w-none"
          onSubmit={submit}
          noValidate
        >
          <div>
            <div className="hidden items-center justify-between gap-3 pb-2.5 lg:flex">
              <span className="pf-label">New workspace specification</span>
              <ThemeToggle compact />
            </div>

            <div>
              <h1 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                {isFirstRun
                  ? 'Create your first workspace'
                  : 'Create your workspace'}
              </h1>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Configure your organization, administrator account, and initial
                department.
              </p>
            </div>

            {apiWarning ? (
              <div className="pf-notice pf-notice-info mt-2.5 py-2 text-xs">
                <div>
                  <strong>API server offline</strong>
                  <p>{apiWarning}</p>
                </div>
              </div>
            ) : null}

            <div className="mt-3 space-y-2.5">
              {/* 01 · Organization */}
              <div className="pf-step-rule">01 · Organization</div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Organization name</span>
                  <input
                    required
                    minLength={2}
                    aria-invalid={
                      submittedAttempt && organizationName.trim().length < 2
                    }
                    className={`pf-input ${
                      submittedAttempt && organizationName.trim().length < 2
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={organizationName}
                    onChange={(event) => {
                      const nextName = event.target.value;
                      setOrganizationName(nextName);
                      if (!slugTouched) {
                        setOrganizationSlug(deriveSlug(nextName));
                      }
                    }}
                    placeholder="PT Surya Karya Manufaktur"
                  />
                </label>

                <label className="pf-field">
                  <span>Workspace slug</span>
                  <input
                    required
                    aria-invalid={Boolean(
                      (organizationSlug || submittedAttempt) && !slugValid,
                    )}
                    className={`pf-input pf-mono text-sm ${
                      (organizationSlug || submittedAttempt) && !slugValid
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={organizationSlug}
                    onChange={(event) => {
                      setSlugTouched(true);
                      setOrganizationSlug(
                        event.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9\s-]/g, '')
                          .replace(/\s+/g, '-')
                          .replace(/-+/g, '-'),
                      );
                    }}
                    placeholder="surya-manufaktur"
                  />
                </label>
              </div>

              {/* 02 · Administrator */}
              <div className="pf-step-rule pt-0.5">02 · Administrator</div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Full name</span>
                  <input
                    required
                    minLength={2}
                    aria-invalid={
                      submittedAttempt && adminName.trim().length < 2
                    }
                    className={`pf-input ${
                      submittedAttempt && adminName.trim().length < 2
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                    placeholder="Ratna Wijaya"
                  />
                </label>

                <label className="pf-field">
                  <span>Work email</span>
                  <input
                    required
                    type="email"
                    aria-invalid={Boolean(
                      (adminEmail || submittedAttempt) && !emailValid,
                    )}
                    className={`pf-input ${
                      (adminEmail || submittedAttempt) && !emailValid
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={adminEmail}
                    onChange={(event) => setAdminEmail(event.target.value)}
                    placeholder="ratna@suryakarya.co.id"
                    autoComplete="email"
                  />
                </label>
              </div>

              <div className="pf-field">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="pf-register-password"
                    className="font-medium text-ink"
                  >
                    Password
                  </label>
                  <span
                    className={`pf-num text-xs ${
                      passwordValid
                        ? 'font-medium text-success'
                        : 'text-ink-tertiary'
                    }`}
                  >
                    {passwordValid
                      ? 'Ready (8+ chars)'
                      : `${adminPassword.length}/8+ chars`}
                  </span>
                </div>
                <div className="pf-input-wrap">
                  <input
                    id="pf-register-password"
                    required
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    aria-invalid={submittedAttempt && !passwordValid}
                    className={`pf-input ${
                      submittedAttempt && !passwordValid
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={adminPassword}
                    onChange={(event) => setAdminPassword(event.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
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

              {/* 03 · Initial Department */}
              <div className="pf-step-rule pt-0.5">03 · Initial department</div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Department name</span>
                  <input
                    required
                    minLength={2}
                    aria-invalid={
                      submittedAttempt && departmentName.trim().length < 2
                    }
                    className={`pf-input ${
                      submittedAttempt && departmentName.trim().length < 2
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={departmentName}
                    onChange={(event) => {
                      const nextDept = event.target.value;
                      setDepartmentName(nextDept);
                      if (!deptCodeTouched) {
                        setDepartmentCode(deriveDepartmentCode(nextDept));
                      }
                    }}
                    placeholder="Finance & Procurement"
                  />
                </label>

                <label className="pf-field">
                  <span>Department code</span>
                  <input
                    required
                    maxLength={12}
                    aria-invalid={Boolean(
                      (departmentCode || submittedAttempt) &&
                        !departmentCodeValid,
                    )}
                    className={`pf-input pf-mono text-sm ${
                      (departmentCode || submittedAttempt) &&
                      !departmentCodeValid
                        ? 'pf-input-invalid'
                        : ''
                    }`}
                    value={departmentCode}
                    onChange={(event) => {
                      setDeptCodeTouched(true);
                      setDepartmentCode(
                        event.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, ''),
                      );
                    }}
                    placeholder="FIN"
                  />
                </label>
              </div>

              <label
                className={`flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-xs transition-colors ${
                  includeSampleData
                    ? 'border-accent-border bg-accent-soft text-ink'
                    : 'border-line bg-subtle text-ink-secondary hover:border-line-strong'
                }`}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  checked={includeSampleData}
                  onChange={(event) =>
                    setIncludeSampleData(event.target.checked)
                  }
                />
                <span>
                  Load starter sample data{' '}
                  <span className="text-ink-tertiary">
                    (5 roles, budgets &amp; requests)
                  </span>
                </span>
              </label>

              {error ? (
                <div className="pf-notice pf-notice-error" role="alert">
                  <AlertTriangleIcon
                    size={15}
                    className="mt-0.5 shrink-0 text-danger"
                  />
                  <div className="min-w-0">
                    <strong>Workspace creation failed</strong>
                    <p>{error}</p>
                  </div>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="pf-btn pf-btn-primary w-full font-semibold"
              >
                <span>
                  {busy ? 'Creating workspace…' : 'Create workspace'}
                </span>
                <ChevronRightIcon size={15} />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-line-subtle pt-2.5 text-sm text-ink-secondary">
            <span>Already have a workspace?</span>
            <Link href="/" className="pf-link font-semibold">
              Sign in
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
