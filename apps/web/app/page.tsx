"use client";

import { FormEvent, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { LAST_ORG_SLUG_KEY, useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { BrandLogo } from "../components/brand-logo";
import {
  CheckIcon,
  FileTextIcon,
  LayersMatchIcon,
  PlayBoltIcon,
  ReceiptIcon,
  RepeatIcon,
  ShoppingCartIcon,
} from "../components/icons";

const workflow = [
  {
    label: "Request",
    description: "Capture demand",
    icon: FileTextIcon,
  },
  {
    label: "Approve",
    description: "Route controls",
    icon: CheckIcon,
  },
  {
    label: "Source",
    description: "Compare quotes",
    icon: RepeatIcon,
  },
  {
    label: "Order",
    description: "Commit spend",
    icon: ShoppingCartIcon,
  },
  {
    label: "Verify",
    description: "AI 3-way match",
    icon: LayersMatchIcon,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, login, startDemo } = useAuth();

  const setup = useQuery({
    queryKey: ["setup-status"],
    queryFn: api.setupStatus,
    staleTime: 30000,
    retry: false,
  });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState("");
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
      router.replace("/dashboard");
    }
  }, [user, router]);

  if (user) {
    return null;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      await login(email.trim(), password, slug.trim() || undefined);
      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in to the workspace.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function launchDemo() {
    if (busy || demoLoading) return;
    setDemoLoading(true);
    setError("");
    try {
      await startDemo("ADMIN");
      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to launch live demo workspace.",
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
        <div className="pf-login-visual-head">
          <BrandLogo inverted />
        </div>

        <div className="pf-login-copy">
          <div className="pf-login-kicker">Procurement workflow</div>

          <h1>
            Procurement
            <br />
            <span>under control.</span>
          </h1>

          <p>
            A traceable workspace for demand, approvals, sourcing, purchasing,
            receiving, and invoice verification.
          </p>

          <div className="pf-login-flow">
            {workflow.map((item, index) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.label}
                  className="pf-login-flow-item"
                  style={
                    {
                      "--pf-flow-delay": `${index * 90}ms`,
                    } as React.CSSProperties
                  }
                >
                  <div className="pf-login-flow-top">
                    <div className="pf-login-flow-icon">
                      <Icon size={15} />
                    </div>

                    <span className="pf-login-flow-index">0{index + 1}</span>
                  </div>

                  <strong>{item.label}</strong>
                  <span>{item.description}</span>

                  {index < workflow.length - 1 ? (
                    <div className="pf-login-flow-connector">
                      <span />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="pf-login-proof">
            <div className="pf-login-proof-line" />

            <div>
              <span>Designed for operational control</span>
              <strong>Multi-tenant · RBAC · Auditable workflow</strong>
            </div>
          </div>
        </div>

        <div className="pf-login-visual-foot">
          <span>ProcureFlow</span>
          <span>Operational procurement platform</span>
        </div>
      </section>

      <section className="pf-login-panel">
        <div className="pf-login-panel-inner">
          <div className="pf-login-mobile-brand">
            <BrandLogo />
          </div>

          <form onSubmit={submit} className="pf-login-card">
            <div className="pf-login-card-head">
              <div className="pf-login-card-eyebrow">Secure sign in</div>

              <h2>Open your workspace</h2>

              <p>
                Evaluate ProcureFlow instantly in an isolated enterprise sandbox
                or sign in to your organization workspace.
              </p>
            </div>

            <div className="pf-demo-cta-box">
              <div className="pf-demo-cta-meta">
                <span className="pf-demo-cta-badge">Instant Evaluator Sandbox</span>
                <span className="pf-demo-cta-sub">
                  Zero signup · Pre-loaded POs, GRNs &amp; AI 3-Way Match Audit
                </span>
              </div>
              <button
                type="button"
                disabled={busy || demoLoading}
                onClick={launchDemo}
                className="pf-demo-cta-btn"
              >
                <PlayBoltIcon size={15} />
                <span>
                  {demoLoading
                    ? "Provisioning demo sandbox…"
                    : "Try Live Demo (One-Click)"}
                </span>
                <span aria-hidden="true" className="ml-auto">
                  →
                </span>
              </button>
            </div>

            <div className="pf-login-divider">
              <span>or sign in with workspace credentials</span>
            </div>

            <div className="pf-login-form">
              <label className="pf-login-field">
                <span>Organization slug (optional)</span>

                <div className="pf-login-input-wrap">
                  <input
                    className="pf-input pf-login-input"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="Optional if your email is in one workspace"
                    autoComplete="organization"
                  />
                </div>
              </label>

              <label className="pf-login-field">
                <span>Email</span>

                <div className="pf-login-input-wrap">
                  <input
                    required
                    className="pf-input pf-login-input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                  />
                </div>
              </label>

              <label className="pf-login-field">
                <span>Password</span>

                <div className="pf-login-input-wrap">
                  <input
                    required
                    className="pf-input pf-login-input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    autoComplete="current-password"
                  />
                </div>
              </label>

              {error ? (
                <div className="pf-login-error">
                  <div className="pf-login-error-icon">!</div>

                  <div>
                    <strong>Sign in failed</strong>
                    <p>{error}</p>
                  </div>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="pf-login-submit"
              >
                <span>
                  {busy ? "Opening workspace…" : "Continue to workspace"}
                </span>

                <span
                  className={`pf-login-submit-arrow ${
                    busy ? "is-loading" : ""
                  }`}
                  aria-hidden="true"
                >
                  →
                </span>
              </button>
            </div>

            {canRegister ? (
              <div className="pf-login-setup">
                <div className="pf-login-setup-indicator">+</div>

                <div className="pf-login-setup-copy">
                  <strong>
                    {isFirstRun ? "New deployment" : "Create a workspace"}
                  </strong>

                  <p>
                    {isFirstRun
                      ? "Create the first organization workspace to get started."
                      : "New to ProcureFlow? Create your own isolated workspace with full admin control to explore the platform."}
                  </p>

                  <Link href="/register" className="pf-login-setup-link">
                    {isFirstRun
                      ? "Create first workspace"
                      : "Create a workspace"}
                    <span>→</span>
                  </Link>
                </div>
              </div>
            ) : null}

            <div className="pf-login-meta">
              <span>
                <span className="pf-login-meta-dot" />
                ProcureFlow
              </span>

              <span>Multi-tenant workspace</span>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
