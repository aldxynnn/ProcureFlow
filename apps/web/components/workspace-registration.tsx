'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import {
  BuildingIcon,
  UserIcon,
  WalletIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
} from './icons';
import { useLanguage } from './language';
import { AccessFrame } from './access-frame';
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

  const { t, tr } = useLanguage();
  const [step, setStep] = useState(0);
  const [attempt, setAttempt] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [status, setStatus] = useState({
    initialized: true,
    registrationEnabled: true,
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pendingError = useRef('');
  const firstInvalid = useRef(0);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim());
  const slugValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(organizationSlug.trim());
  const codeValid = /^[A-Za-z0-9_-]{2,12}$/.test(departmentCode.trim());
  const valid = [
    organizationName.trim().length >= 2 && slugValid,
    adminName.trim().length >= 2 && emailValid && adminPassword.length >= 8,
    departmentName.trim().length >= 2 && codeValid,
  ];
  const labels = [tr('Organization'), t('Admin', 'Admin'), tr('Department')];
  const titles = [
    status.initialized
      ? t('Create your workspace', 'Buat ruang kerja')
      : t('Create your first workspace', 'Buat ruang kerja pertama'),
    t('Set up your account', 'Siapkan akun admin'),
    t('Add your first team', 'Tambahkan tim pertama'),
  ];
  const descriptions = [
    t(
      'Start with your organization’s name.',
      'Mulai dengan nama organisasi kamu.',
    ),
    t(
      'You’ll use this email to sign in as administrator.',
      'Gunakan email ini untuk masuk sebagai administrator.',
    ),
    t(
      'This department will manage your first requests and budgets.',
      'Departemen ini akan mengelola permintaan dan anggaran pertama.',
    ),
  ];
  useEffect(() => {
    let active = true;
    api
      .setupStatus()
      .then((result) => {
        if (active) setStatus(result);
      })
      .catch(() => {
        if (active) setOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [loading, user, router]);
  useEffect(() => {
    const missing = valid.indexOf(false);
    firstInvalid.current = missing === -1 ? 2 : missing;
  });
  useEffect(() => {
    // History remembers only the step. Form values stay in this component.
    if (window.history.state?.registrationStep) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    function restore(event: PopStateEvent) {
      const page = Number(event.state?.registrationStep ?? 0);
      if (!Number.isInteger(page) || page < 0 || page > 2) return;
      displayStep(Math.min(page, firstInvalid.current));
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  if (user) return null;
  if (status.initialized && !status.registrationEnabled)
    return (
      <AccessFrame register>
        <div className="pf-auth-card">
          <h1>{t('Registration closed', 'Pendaftaran ditutup')}</h1>
          <p>
            {t(
              'Contact your workspace administrator for access.',
              'Hubungi administrator untuk mendapatkan akses.',
            )}
          </p>
          <Link href="/login" className="pf-link">
            {tr('Sign in')}
          </Link>
        </div>
      </AccessFrame>
    );
  function displayStep(next: number) {
    setStep(next);
    setAttempt(false);
    setError(pendingError.current);
    pendingError.current = '';
    setShowPassword(false);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }
  function move(next: number) {
    if (busy || next < 0 || next > 2) return;
    if (next < step && window.history.state?.registrationStep === step) {
      window.history.go(next - step);
      return;
    }
    if (next > step)
      window.history.pushState(
        { registrationStep: next },
        '',
        next === 1 ? '#admin' : '#department',
      );
    displayStep(next);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!valid[step]) {
      setAttempt(true);
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLInputElement>('[aria-invalid=true]')
          ?.focus(),
      );
      return;
    }
    if (step < 2) {
      move(step + 1);
      return;
    }
    const incomplete = valid.indexOf(false);
    if (incomplete >= 0) {
      move(incomplete);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await registerWorkspace({
        organizationName: organizationName.trim(),
        organizationSlug: organizationSlug.trim().toLowerCase(),
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim().toLowerCase(),
        adminPassword,
        departmentName: departmentName.trim(),
        departmentCode: departmentCode.trim().toUpperCase(),
        includeSampleData,
      });
      router.replace('/dashboard');
    } catch (cause) {
      const msg =
        cause instanceof Error ? cause.message : 'Workspace creation failed';
      const target = /slug|organization name/i.test(msg)
        ? 0
        : /email|password/i.test(msg)
          ? 1
          : 2;
      if (target < step) {
        pendingError.current = msg;
        move(target);
      } else setError(msg);
    } finally {
      setBusy(false);
    }
  }
  const shortName = organizationName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  const nameError = t(
    'Enter at least 2 characters.',
    'Masukkan minimal 2 karakter.',
  );
  const invalid = (bad: boolean) => attempt && bad;
  return (
    <AccessFrame
      register
      phase={step * 0.72}
      preview={
        <div className="pf-setup-preview">
          <div className="pf-preview-label">
            {t('Workspace preview', 'Pratinjau ruang kerja')}
          </div>
          <div className="pf-preview-org">
            <span aria-hidden="true">
              {shortName || <BuildingIcon size={25} />}
            </span>
            <div>
              <h2>
                {organizationName.trim() ||
                  t('Your organization', 'Organisasi kamu')}
              </h2>
              <small>
                {organizationSlug || t('Workspace ID', 'ID ruang kerja')}
              </small>
            </div>
          </div>
          <div className="pf-preview-row">
            <UserIcon size={18} />
            <div>
              <small>{t('Administrator', 'Administrator')}</small>
              <strong>{adminName.trim() || t('Your name', 'Nama kamu')}</strong>
              {adminEmail && <small>{adminEmail}</small>}
            </div>
            {valid[1] && <CheckIcon size={18} />}
          </div>
          <div className="pf-preview-row">
            <WalletIcon size={18} />
            <div>
              <small>{tr('Department')}</small>
              <strong>
                {departmentName.trim() ||
                  t('Your first team', 'Tim pertama kamu')}
                {departmentCode && ' · ' + departmentCode}
              </strong>
            </div>
            {valid[2] && <CheckIcon size={18} />}
          </div>
        </div>
      }
    >
      <form
        className="pf-auth-card pf-setup"
        noValidate
        onSubmit={submit}
        ref={form}
        onChange={() => setError('')}
      >
        <ol
          aria-label={t('Workspace setup', 'Penyiapan ruang kerja')}
          className="pf-setup-steps"
        >
          {labels.map((label, i) => (
            <li key={i} aria-current={i === step ? 'step' : undefined}>
              <button
                type="button"
                disabled={busy || i >= step}
                onClick={() => move(i)}
              >
                <span>{i < step ? <CheckIcon size={13} /> : i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
        <div key={step} className="pf-setup-fields">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              {titles[step]}
            </h1>
            <p className="mt-2 text-ink-tertiary">{descriptions[step]}</p>
          </div>
          {step === 0 && (
            <>
              <label className="pf-field">
                <span>{t('Organization name', 'Nama organisasi')}</span>
                <input
                  className="pf-input"
                  required
                  minLength={2}
                  maxLength={120}
                  autoComplete="organization"
                  value={organizationName}
                  onChange={(e) => {
                    const name = e.target.value;
                    setOrganizationName(name);
                    if (!slugTouched)
                      setOrganizationSlug(
                        deriveSlug(name).slice(0, 64).replace(/-$/, ''),
                      );
                  }}
                  placeholder="PT Surya Karya Manufaktur"
                  aria-invalid={invalid(organizationName.trim().length < 2)}
                />
                {invalid(organizationName.trim().length < 2) && (
                  <small role="alert">{nameError}</small>
                )}
              </label>
              <label className="pf-field">
                <span>{t('Workspace ID', 'ID ruang kerja')}</span>
                <input
                  className="pf-input"
                  required
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={64}
                  value={organizationSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setOrganizationSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9\s-]/g, '')
                        .replace(/\s+/g, '-')
                        .replace(/-+/g, '-'),
                    );
                  }}
                  placeholder="surya-manufaktur"
                  aria-invalid={invalid(!slugValid)}
                />
                {invalid(!slugValid) ? (
                  <small role="alert">
                    {t(
                      'Use letters and numbers with hyphens between words.',
                      'Gunakan huruf atau angka dan pisahkan kata dengan tanda hubung.',
                    )}
                  </small>
                ) : (
                  <small>
                    {t(
                      'We suggest an ID for sign-in. You can edit it here.',
                      'ID untuk masuk dibuat otomatis dan bisa kamu ubah.',
                    )}
                  </small>
                )}
              </label>
            </>
          )}
          {step === 1 && (
            <>
              <label className="pf-field">
                <span>{tr('Full name')}</span>
                <input
                  className="pf-input"
                  required
                  autoComplete="name"
                  maxLength={120}
                  minLength={2}
                  placeholder="Ratna Wijaya"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  aria-invalid={invalid(adminName.trim().length < 2)}
                />
                {invalid(adminName.trim().length < 2) && (
                  <small role="alert">{nameError}</small>
                )}
              </label>
              <label className="pf-field">
                <span>{tr('Work email')}</span>
                <input
                  className="pf-input"
                  required
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  placeholder="ratna@suryakarya.co.id"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  aria-invalid={invalid(!emailValid)}
                />
                {invalid(!emailValid) && (
                  <small role="alert">
                    {t(
                      'Enter a valid email address.',
                      'Masukkan alamat email yang valid.',
                    )}
                  </small>
                )}
              </label>
              <div className="pf-field">
                <label
                  htmlFor="pf-register-password"
                  className="pf-field-label"
                >
                  {tr('Password')}
                </label>
                <div className="pf-input-wrap">
                  <input
                    id="pf-register-password"
                    className="pf-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder={tr('Minimum 8 characters')}
                    required
                    minLength={8}
                    maxLength={128}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    aria-invalid={invalid(adminPassword.length < 8)}
                  />
                  <button
                    type="button"
                    className="pf-input-toggle"
                    aria-label={tr(
                      showPassword ? 'Hide password' : 'Show password',
                    )}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? (
                      <EyeOffIcon size={17} />
                    ) : (
                      <EyeIcon size={17} />
                    )}
                  </button>
                </div>
                {invalid(adminPassword.length < 8) && (
                  <small role="alert">{tr('Minimum 8 characters')}</small>
                )}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <label className="pf-field">
                <span>{tr('Department name')}</span>
                <input
                  className="pf-input"
                  required
                  maxLength={120}
                  minLength={2}
                  placeholder={t(
                    'Finance & Procurement',
                    'Keuangan dan Pengadaan',
                  )}
                  value={departmentName}
                  onChange={(e) => {
                    setDepartmentName(e.target.value);
                    if (!deptCodeTouched)
                      setDepartmentCode(deriveDepartmentCode(e.target.value));
                  }}
                  aria-invalid={invalid(departmentName.trim().length < 2)}
                />
                {invalid(departmentName.trim().length < 2) && (
                  <small role="alert">{nameError}</small>
                )}
              </label>
              <label className="pf-field">
                <span>{t('Department code', 'Kode departemen')}</span>
                <input
                  className="pf-input"
                  required
                  maxLength={12}
                  placeholder="FIN"
                  value={departmentCode}
                  onChange={(e) => {
                    setDeptCodeTouched(true);
                    setDepartmentCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                    );
                  }}
                  aria-invalid={invalid(!codeValid)}
                />
                {invalid(!codeValid) && (
                  <small role="alert">
                    {t(
                      'Enter a code of 2–12 characters.',
                      'Masukkan kode sepanjang 2–12 karakter.',
                    )}
                  </small>
                )}
              </label>
              <label className="pf-sample">
                <input
                  type="checkbox"
                  checked={includeSampleData}
                  onChange={(e) => setIncludeSampleData(e.target.checked)}
                />
                <span>
                  {t('Include sample data', 'Sertakan data contoh')}
                  <small>
                    {t(
                      'Explore five roles with sample budgets and requests.',
                      'Coba lima peran dengan contoh anggaran dan permintaan.',
                    )}
                  </small>
                </span>
              </label>
            </>
          )}
        </div>
        {offline && !error && (
          <p className="pf-notice pf-notice-info" role="status">
            {t(
              'Service unavailable. You can keep filling in your details.',
              'Server belum tersedia. Kamu tetap bisa mengisi formulir.',
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="pf-notice pf-notice-error">
            {tr(error)}
          </p>
        )}
        <div className="pf-step-actions">
          {step > 0 && (
            <button
              type="button"
              className="pf-btn"
              disabled={busy}
              onClick={() => move(step - 1)}
            >
              <ChevronRightIcon size={15} className="rotate-180" />
              {t('Back', 'Kembali')}
            </button>
          )}
          <button
            type="submit"
            className="pf-btn pf-btn-primary"
            disabled={busy || loading}
          >
            {busy
              ? t('Creating workspace…', 'Membuat ruang kerja…')
              : step < 2
                ? t('Continue', 'Lanjutkan')
                : t('Create workspace', 'Buat ruang kerja')}
            <ChevronRightIcon size={15} />
          </button>
        </div>
        <div className="pf-setup-footer">
          {t('Already have a workspace?', 'Sudah punya ruang kerja?')}{' '}
          <Link href="/login" className="pf-link">
            {tr('Sign in')}
          </Link>
        </div>
      </form>
    </AccessFrame>
  );
}
