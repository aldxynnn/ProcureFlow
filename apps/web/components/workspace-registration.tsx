'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { CheckIcon, ShieldIcon } from './icons';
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

  const orgReady = organizationName.trim().length >= 2 && slugValid;
  const adminReady = adminName.trim().length >= 2 && emailValid && passwordValid;
  const deptReady = departmentName.trim().length >= 2 && departmentCodeValid;

  const valid = useMemo(
    () => Boolean(orgReady && adminReady && deptReady),
    [orgReady, adminReady, deptReady],
  );

  const completedSections =
    Number(orgReady) + Number(adminReady) + Number(deptReady);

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
      <div className="pf-auth-backdrop flex min-h-screen items-center justify-center p-6">
        <div className="pf-auth-card w-full max-w-[460px]">
          <BrandMark size={38} />
          <div className="mt-5 text-[11.5px] font-medium text-[#64748B]">
            Registration disabled
          </div>
          <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.025em] text-[#0F172A]">
            This workspace is invite-only.
          </h1>
          <p className="mt-2 text-[13px] leading-[1.55] text-[#475569]">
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

  const checklist = [
    {
      step: '01',
      title: 'Organization',
      subtitle: 'Operating name & tenant slug',
      done: orgReady,
    },
    {
      step: '02',
      title: 'Administrator',
      subtitle: 'Primary governance identity',
      done: adminReady,
    },
    {
      step: '03',
      title: 'First department',
      subtitle: 'Initial cost center & code',
      done: deptReady,
    },
  ];

  return (
    <div className="pf-auth-backdrop min-h-screen">
      {/* Light Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1040px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="inline-flex items-center">
            <BrandLogo size="sm" showTagline={false} />
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden text-[12px] text-[#64748B] sm:inline">
              Already have a workspace?
            </span>
            <Link href="/" className="pf-btn pf-btn-sm">
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1040px] px-5 py-8 sm:px-8 lg:py-10">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[290px_minmax(0,1fr)] lg:gap-10">
          {/* Left Light Progress & Guidance Rail */}
          <aside className="lg:sticky lg:top-24">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#2563EB]">
              {isFirstRun ? 'Workspace initialization' : 'New isolated tenant'}
            </div>
            <h1 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#0F172A]">
              {isFirstRun
                ? 'Create your first workspace'
                : 'Create your workspace'}
            </h1>
            <p className="mt-2 text-[13px] leading-[1.55] text-[#475569]">
              Provision your organization, primary administrator, and first
              operating department in one transactional step.
            </p>

            {/* Progress Indicator */}
            <div className="mt-5 rounded-[12px] border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[#475569]">Setup progress</span>
                <span className="pf-num font-semibold text-[#0F172A]">
                  {completedSections}/3 ready
                </span>
              </div>
              <div className="pf-progress mt-2.5">
                <span style={{ width: `${(completedSections / 3) * 100}%` }} />
              </div>

              <div className="mt-4 space-y-2.5">
                {checklist.map((item) => (
                  <div key={item.step} className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                        item.done
                          ? 'bg-[#2563EB] text-white'
                          : 'border border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B]'
                      }`}
                    >
                      {item.done ? <CheckIcon size={11} /> : item.step}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-[12.5px] font-semibold ${
                          item.done ? 'text-[#0F172A]' : 'text-[#475569]'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white/80 p-3.5 text-[12px] text-[#475569]">
              <ShieldIcon
                size={15}
                className="mt-0.5 shrink-0 text-[#2563EB]"
              />
              <span>
                Every workspace runs with strict tenant isolation, scoped
                vendors, budgets, and append-only audit trails.
              </span>
            </div>
          </aside>

          {/* Right Form Column */}
          <div>
            {apiWarning ? (
              <div className="pf-notice pf-notice-info mb-4">
                <div>
                  <strong>Connecting to API server</strong>
                  <p>{apiWarning}</p>
                </div>
              </div>
            ) : null}

            <form className="space-y-4" onSubmit={submit}>
              <section className="pf-panel p-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="pf-step-dot pf-mono">01</span>
                    <div>
                      <h2 className="pf-card-title">Organization</h2>
                      <p className="pf-card-subtitle">
                        Operating name and unique workspace slug.
                      </p>
                    </div>
                  </div>
                  {orgReady ? (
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
                          ? '!border-[#DC2626]'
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
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="pf-step-dot pf-mono">02</span>
                    <div>
                      <h2 className="pf-card-title">Administrator</h2>
                      <p className="pf-card-subtitle">
                        Primary account with full tenant governance control.
                      </p>
                    </div>
                  </div>
                  {adminReady ? (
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
                        adminEmail && !emailValid ? '!border-[#DC2626]' : ''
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
                    <div className="pf-num flex items-center justify-between text-[11.5px] text-[#64748B]">
                      <span>Minimum 8 characters</span>
                      <span
                        className={
                          passwordValid ? 'font-medium text-[#15803D]' : ''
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
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="pf-step-dot pf-mono">03</span>
                    <div>
                      <h2 className="pf-card-title">First department</h2>
                      <p className="pf-card-subtitle">
                        Initial organizational unit for requests and budgets.
                      </p>
                    </div>
                  </div>
                  {deptReady ? (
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
              </section>

              <label className="pf-panel flex cursor-pointer items-start gap-3 p-4 transition-colors hover:bg-[#F8FAFC]">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  checked={includeSampleData}
                  onChange={(event) =>
                    setIncludeSampleData(event.target.checked)
                  }
                />
                <div>
                  <div className="text-[13px] font-semibold text-[#0F172A]">
                    Load starter workspace data (recommended for evaluation)
                  </div>
                  <p className="mt-0.5 text-[12px] leading-[1.45] text-[#475569]">
                    Seeds Employee, Manager, Procurement, and Finance accounts
                    (sharing your password), 2 budgets, 3 vendors, and 2
                    purchase requests inside your tenant.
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
                <div className="flex items-center gap-2 text-[12px] text-[#475569]">
                  <ShieldIcon size={14} className="text-[#2563EB]" />
                  <span>
                    {includeSampleData
                      ? 'Starter accounts are scoped strictly to this tenant.'
                      : 'Starts cleanly with your org, department, and admin account.'}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={!valid || busy}
                  className="pf-btn pf-btn-primary h-[40px] px-5 text-[13px]"
                >
                  <span>
                    {busy ? 'Creating workspace…' : 'Create workspace'}
                  </span>
                  <span aria-hidden="true">{busy ? '…' : '→'}</span>
                </button>
              </div>
            </form>

            <footer className="mt-7 flex items-center justify-between border-t border-[#E2E8F0] pt-4 text-[12px] text-[#64748B]">
              <span>ProcureFlow · Multi-tenant onboarding</span>
              <Link
                href="/"
                className="font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                Sign in instead →
              </Link>
            </footer>
          </div>
        </div>
      </main>
    </div>
  );
}
