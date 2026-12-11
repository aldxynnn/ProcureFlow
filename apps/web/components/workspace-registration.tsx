'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { AlertTriangleIcon } from './icons';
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
      <main className="pf-auth-backdrop flex flex-col items-center justify-center px-4 py-4 sm:px-6">
        <div className="w-full max-w-[420px]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <BrandLogo size="md" showTagline={false} />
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
    <main className="pf-auth-backdrop flex flex-col items-center justify-center px-4 py-3 sm:px-6">
      <div className="w-full max-w-[476px]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center">
            <BrandLogo size="sm" showTagline={false} />
          </Link>
          <ThemeToggle compact />
        </div>

        <form
          className="pf-auth-card"
          onSubmit={submit}
          noValidate
        >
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
            <div className="pf-notice pf-notice-info mt-3 py-2 text-xs">
              <div>
                <strong>API server offline</strong>
                <p>{apiWarning}</p>
              </div>
            </div>
          ) : null}

          <div className="mt-3.5 space-y-2.5">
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
                  aria-invalid={
                    Boolean((organizationSlug || submittedAttempt) && !slugValid)
                  }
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

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="pf-field">
                <span>Full name</span>
                <input
                  required
                  minLength={2}
                  aria-invalid={submittedAttempt && adminName.trim().length < 2}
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
                  aria-invalid={
                    Boolean((adminEmail || submittedAttempt) && !emailValid)
                  }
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
                    (departmentCode || submittedAttempt) && !departmentCodeValid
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
                  {passwordValid ? 'Ready' : `${adminPassword.length}/8+ chars`}
                </span>
              </div>
                <input
                id="pf-register-password"
                required
                minLength={8}
                type="password"
                aria-invalid={submittedAttempt && !passwordValid}
                className={`pf-input ${
                  submittedAttempt && !passwordValid ? 'pf-input-invalid' : ''
                }`}
                value={adminPassword}
                onChange={(event) => setAdminPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
              />
            </div>

            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-sm border border-line bg-subtle px-3 py-2 text-xs text-ink-secondary transition-colors hover:border-line-strong">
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
            </button>
          </div>

          <div className="mt-3.5 flex items-center justify-between border-t border-line-subtle pt-3 text-sm text-ink-secondary">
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
