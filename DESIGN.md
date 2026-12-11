# DESIGN.md — ProcureFlow

> The design contract for ProcureFlow. Agents and humans must follow it. Change it
> deliberately (and log why) rather than drifting in code.

_Last updated: 2026-12-11 · Platform: Web (responsive desktop-first + mobile approval) · Stack: Next.js 16, React 19, Tailwind CSS 3_

## 1. Product & audience

- **One-liner**: Multi-tenant source-to-pay procurement control plane and deterministic 3-way invoice match ledger for mid-to-large enterprises.
- **Primary user**: Finance controllers, AP auditors, procurement leads, and department managers approving budgets, purchase orders, and supplier invoices on desktop (and occasionally reviewing approvals on mobile).
- **Primary job**: Catch overbilling, quantity discrepancies, and policy violations across Purchase Orders, Goods Receipts, and Supplier Invoices before funds leave the company.
- **Context of use**: Daily operational work in high-trust, audit-sensitive environments where errors cost tens or hundreds of millions of Rupiah. Users value precision, speed, and zero visual ambiguity.
- **Language & locale**: English product UI with Indonesian commercial context (IDR / `Rp`, NPWP, `dd MMM yyyy`, realistic Indonesian enterprise names in demo data).

## 2. Principles (project-specific, with trade-offs)

1. **Ledger clarity over card decoration** — Separate information with 1px hairline rules, whitespace, and tonal bands; never stack bordered cards inside bordered cards.
2. **One primary action per view over button parity** — Every screen highlights at most one solid-accent action; secondary tools stay neutral, destructive actions remain outlined until confirmed.
3. **Domain precision over engineering jargon** — Surface accounting and procurement concepts (PO, GRN, variance, fair payable, dispute memo) rather than internal infrastructure details (`PostgreSQL row locks`, `BullMQ`, raw model fallback chains belong strictly inside Admin System Health).
4. **Accessible density over tiny micro-copy** — Keep high scannability for financial tables while enforcing ≥ 12px for metadata and 14px body text, full keyboard access, and ≥ 44px touch targets on mobile.

## 3. Aesthetic direction

- **Direction**: **Archival Ledger** (Swiss Financial Ledger × Modern Control Plane)
- **Feels like**: Forensic, Ledger-grade, Calm · **Never feels like**: Startup-glitz, Developer-demo
- **Reference anchors (non-software)**: Swiss accounting ledgers, bank clearing statements, and customs shipping manifests (warm paper surface, crisp charcoal ink, hairline rules, strict tabular figures, zero ornamental noise).
- **Signature element**: **3-Way Reconciliation Tape** — an inline horizontal reconciliation strip (`01 PO → 02 GRN → 03 Invoice → Δ Overbill`) styled like an audit clearing slip with aligned tabular numerals and hairline separators, replacing stacked boxes and preventing table clipping.
- **Directions considered & rejected**:
  - *Luminous Institutional Cobalt (previous)* — Rejected: untouched Tailwind Slate + Blue-600 + Inter + sparkle icons read immediately as generic AI SaaS starter.
  - *Dense Terminal Control* — Rejected: permanently dark ultra-compact Bloomberg-style chrome is too intimidating for general Employee requesters.

## 4. Typography

| Role | Family | Source | Weights | Fallback |
| --- | --- | --- | --- | --- |
| UI / body | `IBM Plex Sans` | `next/font/google` (`--font-sans`) | 400, 500, 600, 700 | `system-ui, -apple-system, sans-serif` |
| Mono / data | `IBM Plex Mono` | `next/font/google` (`--font-mono`) | 400, 500, 600 | `ui-monospace, SFMono-Regular, Menlo, monospace` |

| Token | Size / line-height | Weight | Tracking | Usage |
| --- | --- | --- | --- | --- |
| `xs` | 12px / 16px | 500–600 | `+0.04em` (caps) / `0` | Metadata, table headers, badges, kbd, helper copy |
| `sm` | 13px / 19px | 400–600 | `0` | Compact controls, table secondary lines, buttons |
| `base` | 14px / 21px | 400–600 | `0` | Body text, form inputs, table cells, navigation |
| `md` | 16px / 22px | 600 | `-0.015em` | Section headers, modal titles, inspector headings |
| `lg` | 20px / 26px | 600 | `-0.02em` | Auth headings, sub-headings, emphasized totals |
| `xl` | 24px / 30px | 600 | `-0.025em` | Page titles, primary KPI values |
| `2xl` | 30px / 34px | 600 | `-0.03em` | Forensic risk score focal readout |

Rules:
- Minimum font size anywhere in the UI is **12px** (no `9px`–`11.5px` micro-text).
- Apply `font-variant-numeric: tabular-nums` (`.pf-num` / `.pf-mono`) on all currency, dates, quantities, percentages, and IDs.
- Apply `text-wrap: balance` on headings and `text-wrap: pretty` on descriptions (`max-width: 66ch`).
- Sentence case for all headings, labels, and buttons; uppercase reserved strictly for short micro-labels (`12px`, `+0.05em` tracking).

## 5. Color

All colors live as OKLCH custom properties in `apps/web/app/globals.css` and are consumed via semantic Tailwind utilities in `apps/web/tailwind.config.ts`. Zero hardcoded hex colors in React components.

| Role token | Light (Warm Archival Paper) | Dark (Night Archival Graphite) | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `oklch(0.972 0.006 85)` | `oklch(0.165 0.008 245)` | Page canvas |
| `--bg-surface` | `oklch(0.996 0.002 85)` | `oklch(0.205 0.009 245)` | Primary ledger panels, tables, modals |
| `--bg-sidebar` | `oklch(0.952 0.008 85)` | `oklch(0.145 0.008 245)` | Persistent left navigation rail |
| `--bg-subtle` | `oklch(0.960 0.006 85)` | `oklch(0.238 0.010 245)` | Quiet bands, table headers, hover fills |
| `--bg-muted` | `oklch(0.925 0.008 85)` | `oklch(0.278 0.011 245)` | Progress tracks, segmented control wells |
| `--ink-primary` | `oklch(0.205 0.010 245)` | `oklch(0.945 0.006 85)` | Headings, primary data, labels |
| `--ink-secondary` | `oklch(0.415 0.012 245)` | `oklch(0.785 0.008 85)` | Body descriptions, secondary table data |
| `--ink-tertiary` | `oklch(0.505 0.012 245)` | `oklch(0.665 0.008 85)` | Metadata, timestamps, placeholders (≥ 4.5:1) |
| `--border-default` | `oklch(0.872 0.009 85)` | `oklch(0.318 0.010 245)` | Structural 1px hairline borders, inputs |
| `--border-strong` | `oklch(0.768 0.012 85)` | `oklch(0.420 0.012 245)` | Interactive border hover, dashed empties |
| `--border-subtle` | `oklch(0.916 0.007 85)` | `oklch(0.268 0.009 245)` | Internal row & section dividers |
| `--accent` | `oklch(0.425 0.088 188)` | `oklch(0.715 0.105 182)` | Primary action, active nav, selected row |
| `--accent-hover` | `oklch(0.365 0.085 188)` | `oklch(0.768 0.105 182)` | Accent hover state |
| `--accent-soft` | `oklch(0.945 0.022 188)` | `oklch(0.255 0.036 185)` | Selected row tint, active chips |
| `--on-accent` | `oklch(0.992 0.003 85)` | `oklch(0.160 0.020 188)` | Text/icons on solid accent |
| `--danger` | `oklch(0.495 0.175 26)` | `oklch(0.725 0.155 24)` | Overbilling, mismatch, critical risk, rejection |
| `--success` | `oklch(0.445 0.115 152)` | `oklch(0.735 0.115 152)` | Matched, verified, approved |
| `--warning` | `oklch(0.515 0.135 66)` | `oklch(0.785 0.125 75)` | Pending review, partial variance, hold |

- **Accent meaning**: Deep Petroleum Teal signals primary user intent (submit/approve/run audit), active selection, and keyboard focus.
- **Contrast verified**: Primary ink on surface > 14:1 (light) & > 13:1 (dark); tertiary metadata ≥ 4.8:1 (light) & ≥ 5.1:1 (dark); `--on-accent` on `--accent` > 7.5:1 (light) & > 8.2:1 (dark).
- **Rules**: Maximum one solid-accent primary button per view/panel. No gradients on buttons, logos, or page backdrops.

## 6. Layout & spacing

- **Base unit**: 4px (`4 / 8 / 12 / 16 / 20 / 24 / 32`)
- **Grid**: Persistent 244px left sidebar on desktop (`≥ 1024px`), fluid workspace max-width `1380px` (`1440px` for 3-Way Match).
- **Breakpoints**: Mobile `< 640px`, Tablet `640px–1023px`, Desktop `≥ 1024px`, Wide `≥ 1280px`.
- **Density**: Ledger-compact on desktop (`36px` controls, `44px` table rows), touch-safe on mobile (`44px` minimum interactive controls on `< 640px`).

## 7. Shape & elevation

- **Radius scale (3 functional tokens)**:
  - `--radius-sm: 4px` — badges, kbd tags, inline pills, risk chips
  - `--radius-md: 8px` — panels, buttons, inputs, nav items, modals
  - `--radius-pill: 9999px` — progress tracks, status indicator dots
- **Borders**: 1px solid `--border-default` is the primary structural separator.
- **Shadows**: Zero decorative shadows on flat panels or buttons; `--shadow-overlay` reserved strictly for floating popovers, command palette, modals, and toasts.
- **Separation rule**: Hairline border OR subtle tonal band (`--bg-subtle`) — never border + heavy shadow + backdrop-blur together.

## 8. Motion

- **Durations**: `--dur-fast: 140ms`, `--dur-base: 200ms` · **Easing**: `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`
- **What animates**: Specific properties only (`background-color`, `border-color`, `color`, `transform`, `width`, `opacity`). Never `transition: all`.
- **What never animates**: Page sections scrolling in, decorative hover scaling (`hover:scale-*`), pulsing badges.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables smooth scrolling, skeleton shimmer, spinner rotation, and collapses transitions to `0.01ms`.

## 9. Iconography & imagery

- **Icon set**: Custom crisp 24×24 outline SVG set in `apps/web/components/icons.tsx` (`strokeWidth="1.6"`, rounded joins).
- **Sizing**: `15px–16px` alongside `13px–14px` UI text.
- **Never**: Sparkle/magic icons (`✦`/`✨`) on AI controls, external diagonal arrows (`↗`) on internal links, emoji as UI chrome, decorative non-interactive icon boxes (`.pf-step-dot` with icons), duplicate sidebar icons (`Audit trail` uses ledger/document history icon; `Administration` uses sliders/settings icon).

## 10. Components

- **Buttons**: Solid accent (`.pf-btn-primary`, max 1 per screen/flow), neutral outline (`.pf-btn`), destructive outline (`.pf-btn-danger`), compact (`.pf-btn-sm`). Every button has `:focus-visible` `2px` ring with `2px` offset.
- **Inputs & forms**: Persistent `<label>` above every input (never placeholder-only labels). Helper/validation text inline; never rely on red borders alone.
- **Cards/Panels**: `.pf-panel` is a flat bordered container (`--bg-surface` + 1px `--border-default`, `--radius-md`). Inside a panel, separate subsections with `1px` `--border-subtle` dividers or `--bg-subtle` bands — never nested `.pf-panel` boxes.
- **Tables**: Left-align text, right-align tabular numbers, `12px` uppercase tracked headers, keyboard-selectable rows (`tabIndex={0}`, `Enter`/`Space`, `aria-selected`) where rows open an inspector.
- **Overlays**: Scrim overlay (`--scrim`, no backdrop blur) with Escape-to-close, click-outside-to-close, and clear focus ring.
- **Theme switcher**: Automatic system light/dark via `prefers-color-scheme` with optional user override stored in `localStorage` (`pf_theme`).

## 11. Voice & microcopy

- **Tone**: Direct, verifiable, institutional — like a senior financial controller.
- **Words we use**: Reconcile, variance, fair payable, commitment, goods receipt, exception, dispute notice.
- **Words we never use**: `Acme`, LLM cliché demo names (*Elena Rostova*, *Marcus Vance*, *Meridian*, *Hyperion*, *Apex*), hype adjectives (*seamless*, *effortless*, *unlock*), raw backend internals in end-user copy (`PostgreSQL row locks`, `Magic-byte verified`, `error boundary`, `Failed to fetch`).

## 12. Platform notes

- **Web**: Use `100dvh`/`min-h-dvh` (never `100vh`). Wrap hover states in `@media (hover: hover)` where practical to avoid sticky mobile hovers. Set `color-scheme: light dark` and dual `themeColor` metadata. Keep login & registration single-viewport on `1280×720` desktop.

## 13. Project-specific don'ts

- No gradients on buttons, logos, or auth backdrops.
- No sparkle icons on audit/OCR buttons.
- No diagonal `↗` external arrows on internal app links.
- No hardcoded hex values inside `.tsx` files.
- No text smaller than `12px`.
- No permanent open creation forms pushing registers off-screen (use collapsible action drawers/panels on `budgets`, `vendors`, and stepped tabs on `rfqs`).

## 14. Decision log

| Date | Decision | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-11 | Adopted **Archival Ledger** with `IBM Plex Sans` + `IBM Plex Mono`, warm paper light + night graphite dark, and Deep Petroleum Teal accent | Replaces generic Tailwind Slate + Blue-600 + Inter AI-starter aesthetic with high-trust financial clarity and full dark mode support | Cobalt institutional (too generic), dark-only terminal (too dense for requesters) |
| 2026-12-11 | Retained `Nusantara Cloud Systems` and `meridian-enterprise-demo` internal slug + `PT Vanguard Keamanan Siber` OCR sample legal name while replacing cliché demo user/org/vendor display names | Preserves E2E tests and bundled PDF OCR sample compatibility while eliminating cliché LLM names (*Elena Rostova*, *Marcus Vance*, *Meridian*, *Hyperion*, *Apex*) | Regenerating PDF binary + breaking slug guard |
