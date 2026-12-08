'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { AlertTriangleIcon, ShieldIcon } from './icons';
import { BrandLogo } from './brand-logo';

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
          'The API server is waking up or unreachable right now. You can fill out the form and wait a moment before submitting.',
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
          <div className="mb-4 flex justify-center">
            <BrandLogo size="md" showTagline={false} />
          </div>
          <div className="pf-auth-card text-center">
            <div className="text-[11.5px] font-medium text-[#64748B]">
              Registration disabled
            </div>
            <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0F172A]">
              This workspace is invite-only.
            </h1>
            <p className="mt-2 text-[12.5px] leading-[1.55] text-[#475569]">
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
    if (!valid || busy) return;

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
      setError(
        cause instanceof Error ? cause.message : 'Workspace creation failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pf-auth-backdrop flex flex-col items-center justify-center px-4 py-4 sm:px-6">
      <div className="w-full max-w-[460px]">
        <div className="mb-3.5 flex justify-center">
          <Link href="/" className="inline-flex items-center">
            <BrandLogo size="sm" showTagline={false} />
          </Link>
        </div>

        <form
          className="pf-auth-card !px-5 !py-5 sm:!px-7 sm:!py-5"
          onSubmit={submit}
        >
          <div className="text-center">
            <h1 className="text-[19px] font-semibold leading-[1.25] tracking-[-0.025em] text-[#0F172A]">
              {isFirstRun
                ? 'Create your first workspace'
                : 'Create your workspace'}
            </h1>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Set up your organization, admin account, and initial department
            </p>
          </div>

          {apiWarning ? (
            <div className="pf-notice pf-notice-info mt-3 !px-3 !py-2 text-[11.5px]">
              <div>
                <strong>Connecting to API server</strong>
                <p>{apiWarning}</p>
              </div>
            </div>
          ) : null}

          <div className="mt-3.5 space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="pf-field !gap-1">
                <span>Organization name</span>
                <input
                  required
                  minLength={2}
                  className="pf-input h-[36px] py-0"
                  value={organizationName}
                  onChange={(event) => {
                    const nextName = event.target.value;
                    setOrganizationName(nextName);
                    if (!slugTouched) {
                      setOrganizationSlug(deriveSlug(nextName));
                    }
                  }}
                  placeholder="Acme Manufacturing"
                />
              </label>

              <label className="pf-field !gap-1">
                <span>Workspace slug</span>
                <input
                  required
                  className={`pf-input pf-mono h-[36px] py-0 text-[12.5px] ${
                    organizationSlug && !slugValid ? '!border-[#DC2626]' : ''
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
                  placeholder="acme-manufacturing"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="pf-field !gap-1">
                <span>Full name</span>
                <input
                  required
                  minLength={2}
                  className="pf-input h-[36px] py-0"
                  value={adminName}
                  onChange={(event) => setAdminName(event.target.value)}
                  placeholder="Alicia Tan"
                />
              </label>

              <label className="pf-field !gap-1">
                <span>Work email</span>
                <input
                  required
                  type="email"
                  className={`pf-input h-[36px] py-0 ${
                    adminEmail && !emailValid ? '!border-[#DC2626]' : ''
                  }`}
                  value={adminEmail}
                  onChange={(event) => setAdminEmail(event.target.value)}
                  placeholder="admin@company.com"
                  autoComplete="email"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="pf-field !gap-1">
                <span>Department name</span>
                <input
                  required
                  minLength={2}
                  className="pf-input h-[36px] py-0"
                  value={departmentName}
                  onChange={(event) => {
                    const nextDept = event.target.value;
                    setDepartmentName(nextDept);
                    if (!deptCodeTouched) {
                      setDepartmentCode(deriveDepartmentCode(nextDept));
                    }
                  }}
                  placeholder="Engineering"
                />
              </label>

              <label className="pf-field !gap-1">
                <span>Department code</span>
                <input
                  required
                  maxLength={12}
                  className={`pf-input pf-mono h-[36px] py-0 text-[12.5px] ${
                    departmentCode && !departmentCodeValid
                      ? '!border-[#DC2626]'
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
                  placeholder="ENG"
                />
              </label>
            </div>

            <div className="pf-field !gap-1">
              <div className="flex items-center justify-between text-[12px]">
                <label
                  htmlFor="pf-register-password"
                  className="font-medium text-[#0F172A]"
                >
                  Password
                </label>
                <span
                  className={`pf-num text-[11px] ${
                    passwordValid
                      ? 'font-medium text-[#15803D]'
                      : 'text-[#64748B]'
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
                className="pf-input h-[36px] py-0"
                value={adminPassword}
                onChange={(event) => setAdminPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[12px] text-[#475569] transition-colors hover:border-[#CBD5E1]">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 shrink-0 accent-[#2563EB]"
                checked={includeSampleData}
                onChange={(event) =>
                  setIncludeSampleData(event.target.checked)
                }
              />
              <span>
                Load starter sample data{' '}
                <span className="text-[#64748B]">(5 roles, budgets &amp; PRs)</span>
              </span>
            </label>

            {error ? (
              <div className="pf-notice pf-notice-error !px-3 !py-2" role="alert">
                <AlertTriangleIcon
                  size={15}
                  className="mt-0.5 shrink-0 text-[#DC2626]"
                />
                <div>
                  <strong>Workspace creation failed</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={!valid || busy}
              className="pf-btn pf-btn-primary h-[38px] w-full text-[13px] font-semibold"
            >
              <span>
                {busy ? 'Creating workspace…' : 'Create workspace'}
              </span>
              <span aria-hidden="true">{busy ? '…' : '→'}</span>
            </button>
          </div>

          <div className="mt-3.5 flex items-center justify-center gap-1.5 border-t border-[#EEF2F6] pt-3 text-[12.5px] text-[#64748B]">
            <span>Already have a workspace?</span>
            <Link
              href="/"
              className="font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Sign in
            </Link>
          </div>
        </form>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[#94A3B8]">
          <ShieldIcon size={12} className="text-[#64748B]" />
          <span>Strict multi-tenant isolation · Append-only audit trail</span>
        </div>
      </div>
    </main>
  );
}
