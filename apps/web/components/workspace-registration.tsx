'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { BuildingIcon, CheckIcon, ShieldIcon } from './icons';
import { BrandLogo, BrandMark } from './brand-logo';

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

  const valid = useMemo(
    () =>
      Boolean(
        organizationName.trim().length >= 2 &&
          slugValid &&
          adminName.trim().length >= 2 &&
          emailValid &&
          passwordValid &&
          departmentName.trim().length >= 2 &&
          departmentCodeValid,
      ),
    [
      organizationName,
      slugValid,
      adminName,
      emailValid,
      passwordValid,
      departmentName,
      departmentCodeValid,
    ],
  );

  const completedSections =
    Number(Boolean(organizationName.trim().length >= 2 && slugValid)) +
    Number(
      Boolean(adminName.trim().length >= 2 && emailValid && passwordValid),
    ) +
    Number(Boolean(departmentName.trim().length >= 2 && departmentCodeValid));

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
      <div className="flex min-h-screen items-center justify-center bg-[#F6F6F4] p-6">
        <div className="pf-panel w-full max-w-[460px] p-7">
          <BrandMark size={38} />
          <div className="mt-5 text-[11.5px] font-medium text-[#6E737A]">
            Registration disabled
          </div>
          <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.025em] text-[#111315]">
            This workspace is invite-only.
          </h1>
          <p className="mt-2 text-[13px] leading-[1.55] text-[#4A4F55]">
            Public workspace creation has been disabled by the administrator.
            Sign in with an existing organization account to continue.
          </p>
          <Link href="/" className="pf-btn pf-btn-primary mt-5">
            Go to sign in
          </Link>
        </div>
      </div>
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
    <div className="grid min-h-screen grid-cols-1 bg-[#F6F6F4] lg:grid-cols-[400px_minmax(0,1fr)]">
      <aside className="hidden flex-col justify-between border-r border-[#1E2126] bg-[#111315] p-9 text-zinc-100 lg:flex">
        <div>
          <Link href="/" className="inline-block">
            <BrandLogo inverted />
          </Link>

          <div className="mt-10 text-[11.5px] font-medium text-[#34D399]">
            {isFirstRun ? 'First-run initialization' : 'New isolated tenant'}
          </div>
          <h1 className="mt-2 text-[28px] font-semibold leading-[1.18] tracking-[-0.03em] text-white">
            {isFirstRun
              ? 'Establish the control layer first.'
              : 'Launch an isolated procurement tenant.'}
          </h1>
          <p className="mt-3 text-[13px] leading-[1.6] text-zinc-400">
            Provision your organization, primary administrator, and first
            operating department in one transactional step.
          </p>

          <div className="mt-8 space-y-3">
            <div className="flex items-start gap-3 rounded-[8px] border border-white/10 bg-white/[0.03] p-3.5">
              <span className="mt-0.5 text-[#34D399]">
                <BuildingIcon size={15} />
              </span>
              <div>
                <div className="text-[12.5px] font-semibold text-white">
                  Isolated Organization
                </div>
                <div className="mt-0.5 text-[12px] text-zinc-400">
                  Dedicated tenant slug, vendors, budgets, and audit ledger.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-[8px] border border-white/10 bg-white/[0.03] p-3.5">
              <span className="mt-0.5 text-[#34D399]">
                <ShieldIcon size={15} />
              </span>
              <div>
                <div className="text-[12.5px] font-semibold text-white">
                  Administrator Account
                </div>
                <div className="mt-0.5 text-[12px] text-zinc-400">
                  Full control over users, RBAC roles, reporting lines, and
                  observability.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-[8px] border border-white/10 bg-white/[0.03] p-3.5">
              <span className="mt-0.5 text-[#34D399]">
                <CheckIcon size={15} />
              </span>
              <div>
                <div className="text-[12.5px] font-semibold text-white">
                  Optional Starter Dataset
                </div>
                <div className="mt-0.5 text-[12px] text-zinc-400">
                  Seed starter role accounts, budgets, vendors, and purchase
                  requests.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-4 text-[12px] text-zinc-400">
          <span>Multi-tenant isolation</span>
          <Link href="/" className="font-medium text-white hover:text-[#34D399]">
            Return to sign in →
          </Link>
        </div>
      </aside>

      <main className="px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-[680px]">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <BrandLogo />
            <Link href="/" className="pf-btn pf-btn-sm">
              Sign in
            </Link>
          </div>

          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="pf-eyebrow">
                {isFirstRun
                  ? 'Workspace initialization'
                  : 'Workspace registration'}
              </div>
              <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[#111315]">
                {isFirstRun
                  ? 'Create your first workspace'
                  : 'Create your workspace'}
              </h2>
              <p className="mt-1 text-[13px] text-[#4A4F55]">
                Creates an isolated organization tenant and signs you in as its
                administrator.
              </p>
            </div>

            <div className="pf-num rounded-[6px] border border-[#E4E4E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4A4F55]">
              <strong className="text-[#111315]">{completedSections}/3</strong>{' '}
              sections ready
            </div>
          </header>

          <div className="pf-progress mt-4">
            <span style={{ width: `${(completedSections / 3) * 100}%` }} />
          </div>

          {apiWarning ? (
            <div className="pf-notice pf-notice-info mt-4">
              <div>
                <strong>Connecting to API server</strong>
                <p>{apiWarning}</p>
              </div>
            </div>
          ) : null}

          <form className="mt-5 space-y-4" onSubmit={submit}>
            <section className="pf-panel p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#EFEFEA] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="pf-step-dot pf-mono">01</span>
                  <div>
                    <h3 className="pf-card-title">Organization</h3>
                    <p className="pf-card-subtitle">
                      Operating name and unique workspace slug.
                    </p>
                  </div>
                </div>
                {organizationName.trim().length >= 2 && slugValid ? (
                  <span className="pf-badge pf-badge-success">
                    <CheckIcon size={11} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Organization name</span>
                  <input
                    required
                    minLength={2}
                    className="pf-input"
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

                <label className="pf-field">
                  <span>Organization slug</span>
                  <input
                    required
                    className={`pf-input pf-mono ${
                      organizationSlug && !slugValid
                        ? '!border-[#B42318]'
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
                    placeholder="acme-manufacturing"
                  />
                </label>
              </div>
            </section>

            <section className="pf-panel p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#EFEFEA] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="pf-step-dot pf-mono">02</span>
                  <div>
                    <h3 className="pf-card-title">Administrator</h3>
                    <p className="pf-card-subtitle">
                      Primary account with full tenant governance control.
                    </p>
                  </div>
                </div>
                {adminName.trim().length >= 2 &&
                emailValid &&
                passwordValid ? (
                  <span className="pf-badge pf-badge-success">
                    <CheckIcon size={11} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Full name</span>
                  <input
                    required
                    minLength={2}
                    className="pf-input"
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                    placeholder="Alicia Tan"
                  />
                </label>

                <label className="pf-field">
                  <span>Email address</span>
                  <input
                    required
                    type="email"
                    className={`pf-input ${
                      adminEmail && !emailValid ? '!border-[#B42318]' : ''
                    }`}
                    value={adminEmail}
                    onChange={(event) => setAdminEmail(event.target.value)}
                    placeholder="admin@company.com"
                  />
                </label>

                <label className="pf-field sm:col-span-2">
                  <span>Administrator password</span>
                  <input
                    required
                    minLength={8}
                    type="password"
                    className="pf-input"
                    value={adminPassword}
                    onChange={(event) => setAdminPassword(event.target.value)}
                    placeholder="At least 8 characters"
                  />
                  <div className="pf-num flex items-center justify-between text-[11.5px] text-[#6E737A]">
                    <span>Minimum 8 characters</span>
                    <span
                      className={
                        passwordValid ? 'font-medium text-[#086646]' : ''
                      }
                    >
                      {passwordValid
                        ? 'Password accepted'
                        : `${adminPassword.length}/8 characters`}
                    </span>
                  </div>
                </label>
              </div>
            </section>

            <section className="pf-panel p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#EFEFEA] pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="pf-step-dot pf-mono">03</span>
                  <div>
                    <h3 className="pf-card-title">First department</h3>
                    <p className="pf-card-subtitle">
                      Initial organizational unit for requests and budgets.
                    </p>
                  </div>
                </div>
                {departmentName.trim().length >= 2 && departmentCodeValid ? (
                  <span className="pf-badge pf-badge-success">
                    <CheckIcon size={11} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="pf-field">
                  <span>Department name</span>
                  <input
                    required
                    minLength={2}
                    className="pf-input"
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

                <label className="pf-field">
                  <span>Department code</span>
                  <input
                    required
                    maxLength={12}
                    className={`pf-input pf-mono ${
                      departmentCode && !departmentCodeValid
                        ? '!border-[#B42318]'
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
            </section>

            <label className="pf-panel flex cursor-pointer items-start gap-3 p-4 transition-colors hover:bg-[#FAF9F7]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[#141619]"
                checked={includeSampleData}
                onChange={(event) => setIncludeSampleData(event.target.checked)}
              />
              <div>
                <div className="text-[13px] font-semibold text-[#111315]">
                  Load starter workspace data (recommended for evaluation)
                </div>
                <p className="mt-0.5 text-[12px] leading-[1.45] text-[#4A4F55]">
                  Seeds Employee, Manager, Procurement, and Finance accounts
                  (sharing your password), 2 budgets, 3 vendors, and 2 purchase
                  requests inside your tenant.
                </p>
              </div>
            </label>

            {error ? (
              <div className="pf-notice pf-notice-error" role="alert">
                <div>
                  <strong>Workspace creation failed</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-[12px] text-[#4A4F55]">
                <ShieldIcon size={14} className="text-[#086646]" />
                <span>
                  {includeSampleData
                    ? 'Starter accounts are scoped strictly to this tenant.'
                    : 'Starts cleanly with your org, department, and admin account.'}
                </span>
              </div>

              <button
                type="submit"
                disabled={!valid || busy}
                className="pf-btn pf-btn-primary h-[38px] px-4 text-[13px]"
              >
                <span>{busy ? 'Creating workspace…' : 'Create workspace'}</span>
                <span aria-hidden="true">{busy ? '…' : '→'}</span>
              </button>
            </div>
          </form>

          <footer className="mt-6 flex items-center justify-between border-t border-[#E4E4E0] pt-4 text-[12px] text-[#6E737A]">
            <span>ProcureFlow · Multi-tenant onboarding</span>
            <Link href="/" className="font-medium text-[#111315] hover:text-[#086646]">
              Sign in instead →
            </Link>
          </footer>
        </div>
      </main>
    </div>
  );
}
