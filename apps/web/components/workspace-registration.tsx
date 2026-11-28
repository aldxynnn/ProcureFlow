"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import {
  BuildingIcon,
  CheckIcon,
  ShieldIcon,
} from "./icons";
import { BrandMark } from "./brand-logo";

function deriveSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function deriveDepartmentCode(value: string): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9\s]/g, "");
  if (!cleaned) return "";
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 6);
  }
  return cleaned.replace(/\s+/g, "").toUpperCase().slice(0, 4);
}

export function WorkspaceRegistration() {
  const router = useRouter();
  const { user, loading, registerWorkspace } = useAuth();

  const [organizationName, setOrganizationName] = useState("");
  const [organizationSlug, setOrganizationSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const [departmentName, setDepartmentName] = useState("");
  const [departmentCode, setDepartmentCode] = useState("");
  const [deptCodeTouched, setDeptCodeTouched] = useState(false);

  const [includeSampleData, setIncludeSampleData] = useState(false);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    initialized: boolean;
    registrationEnabled: boolean;
  } | null>(null);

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
    Number(Boolean(adminName.trim().length >= 2 && emailValid && passwordValid)) +
    Number(Boolean(departmentName.trim().length >= 2 && departmentCodeValid));

  useEffect(() => {
    api
      .setupStatus()
      .then((value) => {
        setStatus(value);
      })
      .catch((cause) => {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to read workspace state",
        );
        setStatus({ initialized: false, registrationEnabled: true });
      });
  }, []);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/dashboard");
    }
  }, [loading, user, router]);

  if (loading || status === null) {
    return (
      <div className="pf-setup-loading">
        <div className="pf-setup-loading-card">
          <span className="pf-setup-loading-logo">
            <BrandMark size={24} />
          </span>

          <div>
            <strong>Preparing workspace setup</strong>
            <span>Checking service availability.</span>
          </div>
        </div>
      </div>
    );
  }

  if (user) {
    return null;
  }

  if (
    error &&
    !status.initialized &&
    !organizationName &&
    !adminName
  ) {
    return (
      <div className="pf-setup-state">
        <div className="pf-setup-state-card">
          <span className="pf-setup-state-icon">!</span>

          <div className="pf-setup-state-eyebrow">Workspace unavailable</div>

          <h1>
            We could not reach
            <br />
            the API server.
          </h1>

          <p>{error}</p>

          <button
            type="button"
            className="pf-btn pf-btn-primary pf-setup-state-button"
            onClick={() => window.location.reload()}
          >
            Retry connection
          </button>

          <Link href="/" className="pf-setup-back-link">
            Return to sign in
          </Link>
        </div>
      </div>
    );
  }

  if (status.initialized && !status.registrationEnabled) {
    return (
      <div className="pf-setup-state">
        <div className="pf-setup-state-card">
          <span className="pf-setup-state-logo">
            <BrandMark size={42} />
          </span>

          <div className="pf-setup-state-eyebrow">
            Registration disabled
          </div>

          <h1>
            This workspace
            <br />
            is invite-only.
          </h1>

          <p>
            Public workspace creation has been disabled by the administrator.
            Sign in with an existing organization account to continue.
          </p>

          <Link
            href="/"
            className="pf-btn pf-btn-primary pf-setup-state-button"
          >
            Go to sign in
          </Link>

          <div className="pf-setup-state-meta">
            <span>ProcureFlow</span>
            <span>Private tenant mode</span>
          </div>
        </div>
      </div>
    );
  }

  const isFirstRun = !status.initialized;

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!valid || busy) {
      return;
    }

    setBusy(true);
    setError("");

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

      router.replace("/dashboard");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Workspace creation failed",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pf-setup-shell">
      <aside className="pf-setup-aside">
        <div className="pf-setup-aside-top">
          <Link href="/" className="pf-setup-brand">
            <span className="pf-setup-brand-logo">
              <BrandMark size={28} inverted />
            </span>

            <span>
              <strong>
                <span className="pf-brand-procure">Procure</span>
                <span className="pf-brand-flow">Flow</span>
              </strong>

              <small>Procurement control</small>
            </span>
          </Link>
        </div>

        <div className="pf-setup-aside-main">
          <div className="pf-setup-kicker">
            {isFirstRun ? "First-run workspace" : "New workspace"}
          </div>

          <h1>
            {isFirstRun ? (
              <>
                Establish the
                <br />
                control layer first.
              </>
            ) : (
              <>
                Launch an isolated
                <br />
                procurement tenant.
              </>
            )}
          </h1>

          <p>
            Set up your organization, primary administrator, and initial
            operating department in one step. Every workspace is strictly
            isolated by tenant.
          </p>

          <div className="pf-setup-principles">
            <div className="pf-setup-principle">
              <span className="pf-setup-principle-icon">
                <BuildingIcon size={15} />
              </span>

              <span>
                <strong>Isolated Organization</strong>
                <small>
                  Dedicated tenant slug, vendors, budgets, and audit trail.
                </small>
              </span>
            </div>

            <div className="pf-setup-principle">
              <span className="pf-setup-principle-icon">
                <ShieldIcon size={15} />
              </span>

              <span>
                <strong>Administrator Account</strong>
                <small>
                  Full control over users, roles, reporting lines, and settings.
                </small>
              </span>
            </div>

            <div className="pf-setup-principle">
              <span className="pf-setup-principle-icon">
                <CheckIcon size={15} />
              </span>

              <span>
                <strong>Ready-to-Run Structure</strong>
                <small>
                  Optionally load starter role accounts and sample requests.
                </small>
              </span>
            </div>
          </div>
        </div>

        <div className="pf-setup-aside-bottom">
          <span className="pf-setup-secure-dot" />

          <span>Multi-tenant isolated workspace.</span>

          <Link href="/">Return to sign in</Link>
        </div>
      </aside>

      <main className="pf-setup-panel">
        <div className="pf-setup-form-wrap">
          <header className="pf-setup-header">
            <div>
              <div className="pf-setup-eyebrow">
                {isFirstRun
                  ? "Workspace initialization"
                  : "Workspace registration"}
              </div>

              <h2>
                {isFirstRun
                  ? "Create your first workspace"
                  : "Create your workspace"}
              </h2>

              <p>
                These details create your own organization tenant and sign you
                in immediately as its administrator.
              </p>
            </div>

            <div className="pf-setup-progress">
              <strong>{completedSections}/3</strong>
              <span>sections ready</span>
            </div>
          </header>

          <div className="pf-setup-progress-bar">
            <span
              style={{
                width: `${(completedSections / 3) * 100}%`,
              }}
            />
          </div>

          <form className="pf-setup-form" onSubmit={submit}>
            <section className="pf-setup-section">
              <div className="pf-setup-section-head">
                <span className="pf-setup-section-number">01</span>

                <div>
                  <h3>Organization</h3>
                  <p>Define the identity of your ProcureFlow workspace.</p>
                </div>

                {organizationName.trim().length >= 2 && slugValid ? (
                  <span className="pf-setup-section-check">
                    <CheckIcon size={13} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="pf-setup-fields">
                <label className="pf-setup-field">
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

                  <small>
                    The operating name displayed across your workspace.
                  </small>
                </label>

                <label className="pf-setup-field">
                  <span>Organization slug</span>

                  <input
                    required
                    className={`pf-input ${
                      organizationSlug && !slugValid
                        ? "pf-setup-input-invalid"
                        : ""
                    }`}
                    value={organizationSlug}
                    onChange={(event) => {
                      setSlugTouched(true);
                      setOrganizationSlug(
                        event.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9\s-]/g, "")
                          .replace(/\s+/g, "-")
                          .replace(/-+/g, "-"),
                      );
                    }}
                    placeholder="acme-manufacturing"
                  />

                  <small>
                    Unique lowercase identifier (letters, numbers, hyphens).
                  </small>
                </label>
              </div>
            </section>

            <section className="pf-setup-section">
              <div className="pf-setup-section-head">
                <span className="pf-setup-section-number">02</span>

                <div>
                  <h3>Administrator</h3>
                  <p>Create the primary account with administrative control.</p>
                </div>

                {adminName.trim().length >= 2 &&
                emailValid &&
                passwordValid ? (
                  <span className="pf-setup-section-check">
                    <CheckIcon size={13} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="pf-setup-fields">
                <label className="pf-setup-field">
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

                <label className="pf-setup-field">
                  <span>Email address</span>

                  <input
                    required
                    type="email"
                    className={`pf-input ${
                      adminEmail && !emailValid ? "pf-setup-input-invalid" : ""
                    }`}
                    value={adminEmail}
                    onChange={(event) => setAdminEmail(event.target.value)}
                    placeholder="admin@company.com"
                  />
                </label>

                <label className="pf-setup-field pf-setup-field-full">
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

                  <div className="pf-setup-password-meta">
                    <span>Minimum 8 characters.</span>

                    <span className={passwordValid ? "is-valid" : ""}>
                      {passwordValid
                        ? "Password accepted"
                        : `${adminPassword.length}/8 characters`}
                    </span>
                  </div>
                </label>
              </div>
            </section>

            <section className="pf-setup-section">
              <div className="pf-setup-section-head">
                <span className="pf-setup-section-number">03</span>

                <div>
                  <h3>First department</h3>
                  <p>
                    Create the first organizational unit for requests and
                    budgets.
                  </p>
                </div>

                {departmentName.trim().length >= 2 && departmentCodeValid ? (
                  <span className="pf-setup-section-check">
                    <CheckIcon size={13} />
                    Ready
                  </span>
                ) : null}
              </div>

              <div className="pf-setup-fields">
                <label className="pf-setup-field">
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

                <label className="pf-setup-field">
                  <span>Department code</span>

                  <input
                    required
                    maxLength={12}
                    className={`pf-input ${
                      departmentCode && !departmentCodeValid
                        ? "pf-setup-input-invalid"
                        : ""
                    }`}
                    value={departmentCode}
                    onChange={(event) => {
                      setDeptCodeTouched(true);
                      setDepartmentCode(
                        event.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, ""),
                      );
                    }}
                    placeholder="ENG"
                  />

                  <small>
                    2–12 characters. Used as the department identifier.
                  </small>
                </label>
              </div>
            </section>

            <label className="pf-setup-sample-toggle">
              <input
                type="checkbox"
                checked={includeSampleData}
                onChange={(event) => setIncludeSampleData(event.target.checked)}
              />

              <div>
                <strong>
                  Load starter workspace data (recommended for evaluation)
                </strong>
                <span>
                  Seeds sample Employee, Manager, Procurement, and Finance role
                  accounts (sharing your password), 2 operating budgets, 3
                  vendors, and 2 purchase requests inside your new workspace.
                </span>
              </div>
            </label>

            {error ? (
              <div className="pf-setup-error">
                <span className="pf-setup-error-icon">!</span>

                <div>
                  <strong>Workspace creation failed</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <div className="pf-setup-form-footer">
              <div className="pf-setup-form-note">
                <span className="pf-setup-form-note-icon">
                  <ShieldIcon size={13} />
                </span>

                <span>
                  <strong>Isolated tenant environment.</strong>
                  <small>
                    {includeSampleData
                      ? "Starter team accounts and sample data will be scoped strictly to your workspace."
                      : "Starts cleanly with only your organization, department, and admin account."}
                  </small>
                </span>
              </div>

              <button
                type="submit"
                disabled={!valid || busy}
                className="pf-setup-submit"
              >
                <span>
                  {busy ? "Creating workspace…" : "Create workspace"}
                </span>

                <span className="pf-setup-submit-arrow">
                  {busy ? "…" : "→"}
                </span>
              </button>
            </div>
          </form>

          <footer className="pf-setup-page-footer">
            <span>ProcureFlow</span>
            <span>Multi-tenant onboarding</span>
            <Link href="/">Sign in instead</Link>
          </footer>
        </div>
      </main>
    </div>
  );
}
