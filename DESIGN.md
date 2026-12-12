# DESIGN.md — ProcureFlow

> The design contract for ProcureFlow. Agents and humans must follow it. Change it
> deliberately (and log why) rather than drifting in code.

_Last updated: 2026-12-12 · Platform: Web (responsive desktop-first + mobile approval) · Stack: Next.js 16, React 19, Tailwind CSS 3_

## 1. Product & audience

- **One-liner**: Multi-tenant source-to-pay procurement command plane and automated 3-way invoice match control center for mid-to-large enterprises.
- **Primary user**: Finance controllers, AP auditors, procurement leads, and department managers approving budgets, purchase orders, supplier invoices, and anomaly disputes on desktop (and reviewing approvals on mobile).
- **Primary job**: Monitor active procurement velocity, supplier concentration, departmental spend, and catch overbilling or quantity discrepancies across Purchase Orders, Goods Receipts, and Supplier Invoices before funds leave the company.
- **Context of use**: Daily high-stakes operational monitoring where executives and controllers switch quickly between macro spend telemetry and line-item invoice verification.
- **Language & locale**: English product UI with Indonesian commercial context (IDR / `Rp`, NPWP, `dd MMM yyyy`, realistic Indonesian enterprise names in demo data).

## 2. Principles (project-specific, with trade-offs)

1. **Architectural contrast over flat monochrome** — Pair a calm, cool-platinum workspace canvas with matte smoked-graphite KPI modules and deep obsidian analytical panels so focal telemetry jumps off the screen without decorative clutter.
2. **One signature accent with strict intent** — Reserve Crimson Coral (`--accent`) strictly for active navigation, primary focal highlights, top-share data bars, and critical risk alerts; keep action buttons pitch-obsidian (`--btn-dark`) or crisp neutral surfaces.
3. **Top-down command ergonomics over cramped sidebars** — Use a clean horizontal top navigation bar paired with a detached left circular quick-rail on desktop so the entire horizontal canvas stays open for wide data visualizations, supplier distributions, and 3-way reconciliation tables.
4. **Domain precision & real data over decorative vanity** — Every sparkline, supplier share bar, spend category row, and invoice chart reflects real tenant data from ProcureFlow (budgets, POs, PRs, vendors, invoices, 3-way audits) with ≥ 12px legible typography and full keyboard accessibility.

## 3. Aesthetic direction

- **Direction**: **Quantix Obsidian & Coral** (Architectural Platinum Canvas × Smoked Graphite & Matte Obsidian Instrumentation × Crimson Coral Signal)
- **Feels like**: Precision, Executive, Tactile · **Never feels like**: Paper-ledger, Purple-AI-starter, Generic white-card SaaS
- **Reference anchors**: User-provided Quantix Procurement Dashboard reference; precision matte-anodized hardware dashboards (Braun/Dieter Rams telemetry, matte smoked aluminum instruments on cool architectural concrete/platinum).
- **Signature elements**:
  1. **Dual-Tone Instrumentation Surface System** — Cool platinum canvas (`#E8E9EC`) carrying matte smoked-graphite KPI modules (with top-right circular obsidian `↗` jump triggers and minimal sparklines) above deep matte obsidian (`#1A1B1E`) analytical tables and dual-layer bar/line charts.
  2. **Cycle & Utilization Dot-Track Gauge** — Minimal horizontal hairline tracks inside dark analytical rows with semantic colored indicator dots (emerald/amber/coral) and tabular metrics, plus **Key Suppliers** vertical gradient columns capped with crisp top highlights (leading segment in Crimson Coral).
- **Directions considered & rejected**:
  - *Archival Ledger (previous)* — Rejected by user: warm paper + petroleum teal + traditional 244px left sidebar felt too muted/document-like compared to the modern high-contrast obsidian-and-coral executive telemetry direction requested.
  - *Pure Dark SaaS* — Rejected as sole default: loses the unmistakable high-contrast light platinum frame + dark obsidian card tension from the reference image (kept as full Dark Mode toggle option).

## 4. Typography

| Role | Family | Source | Weights | Fallback |
| --- | --- | --- | --- | --- |
| Display / UI / body | `Plus Jakarta Sans` | `next/font/google` (`--font-sans`) | 300, 400, 500, 600, 700 | `system-ui, -apple-system, sans-serif` |
| Mono / data | `JetBrains Mono` | `next/font/google` (`--font-mono`) | 400, 500, 600 | `ui-monospace, SFMono-Regular, Menlo, monospace` |

| Token | Size / line-height | Weight | Tracking | Usage |
| --- | --- | --- | --- | --- |
| `xs` | 12px / 16px | 500–600 | `+0.04em` (caps) / `0` | Table headers, badges, kbd, metadata, chart axis labels |
| `sm` | 13px / 19px | 400–600 | `0` | Top nav links, compact buttons, table secondary lines |
| `base` | 14px / 21px | 400–600 | `0` | Body copy, form inputs, table cells |
| `md` | 16px / 22px | 600 | `-0.015em` | Panel titles, modal titles, section headings |
| `lg` | 20px / 26px | 500–600 | `-0.02em` | Sub-headings, emphasized totals, auth title |
| `xl` | 28px / 34px | 400–500 | `-0.03em` | Page titles (light/regular refined display feel), KPI figures |
| `2xl` | 34px / 38px | 400–500 | `-0.035em` | Dashboard hero title & primary telemetry readouts |

Rules:
- Minimum font size anywhere in the UI is **12px**.
- Apply `font-variant-numeric: tabular-nums` (`.pf-num` / `.pf-mono`) on all currency, dates, quantities, percentages, and IDs.
- Apply `text-wrap: balance` on headings and `text-wrap: pretty` on descriptions (`max-width: 66ch`).

## 5. Color

All colors live as OKLCH custom properties in `apps/web/app/globals.css` and are mapped to semantic Tailwind utilities in `apps/web/tailwind.config.ts`.

| Role token | Light (Platinum & Obsidian) | Dark (Deep Obsidian) | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `oklch(0.928 0.004 255)` | `oklch(0.148 0.006 255)` | Architectural platinum canvas (light) / deep obsidian (dark) |
| `--bg-surface` | `oklch(0.992 0.002 255)` | `oklch(0.200 0.007 255)` | Clean operational panels, forms, light tables |
| `--bg-subtle` | `oklch(0.955 0.004 255)` | `oklch(0.238 0.008 255)` | Secondary wells, pill controls, hover fills |
| `--bg-muted` | `oklch(0.892 0.006 255)` | `oklch(0.280 0.009 255)` | Circular rail tracks, progress wells, inactive toggles |
| `--surface-graphite` | `oklch(0.515 0.008 255)` | `oklch(0.265 0.009 255)` | Signature smoked-graphite floating KPI modules |
| `--surface-obsidian` | `oklch(0.210 0.007 255)` | `oklch(0.175 0.007 255)` | Signature deep matte charcoal analytical cards & tables |
| `--btn-dark` | `oklch(0.165 0.006 255)` | `oklch(0.945 0.004 255)` | Signature solid obsidian pill actions & circular icon controls |
| `--ink-primary` | `oklch(0.175 0.008 255)` | `oklch(0.955 0.004 255)` | Headings, primary data on light surfaces |
| `--ink-secondary` | `oklch(0.395 0.010 255)` | `oklch(0.795 0.007 255)` | Body copy, inactive top nav links |
| `--ink-tertiary` | `oklch(0.495 0.010 255)` | `oklch(0.675 0.008 255)` | Metadata, timestamps, placeholders (≥ 4.6:1) |
| `--ink-on-dark` | `oklch(0.965 0.004 255)` | `oklch(0.965 0.004 255)` | Primary text on graphite & obsidian modules |
| `--ink-on-dark-muted` | `oklch(0.765 0.008 255)` | `oklch(0.745 0.008 255)` | Secondary metadata on obsidian/graphite cards (≥ 5.0:1) |
| `--accent` | `oklch(0.618 0.195 14)` | `oklch(0.655 0.190 14)` | Crimson Coral — active nav pill, chart focal caps, alerts, focus |
| `--accent-hover` | `oklch(0.555 0.195 14)` | `oklch(0.705 0.185 14)` | Accent hover state |
| `--accent-soft` | `oklch(0.945 0.032 14)` | `oklch(0.265 0.052 14)` | Selected row tint, soft coral callout |
| `--on-accent` | `oklch(0.992 0.002 255)` | `oklch(0.992 0.002 255)` | Crisp white text on coral pill |
| `--success` | `oklch(0.525 0.145 150)` | `oklch(0.745 0.145 150)` | Positive deltas, clean match, approved |
| `--warning` | `oklch(0.615 0.155 72)` | `oklch(0.790 0.140 78)` | Pending review, moderate cycle time, hold |
| `--danger` | `oklch(0.565 0.195 16)` | `oklch(0.715 0.175 16)` | Overbilling, discrepancy, critical risk |

- **Accent meaning**: Crimson Coral (`#E94B61` equivalent in OKLCH) exclusively marks active navigation state, primary focal data highlights, and urgent risk/exception signals.
- **Rules**: No purple/indigo/violet gradients anywhere. No gradient text. Subtle matte gradients are permitted ONLY inside the signature smoked-graphite KPI cards, vertical supplier column bars, and the obsidian CTA strip per the reference photo.

## 6. Layout & spacing

- **Base unit**: 4px (`4 / 8 / 12 / 16 / 20 / 24 / 32`)
- **Shell Grid (Desktop ≥ 1200px)**:
  - **Top Horizontal Navigation Bar** (`66px` height): Brand mark left, horizontal pill nav center-left (`aria-label="Primary navigation"`), dual-mode theme capsule + circular notification bell + circular avatar right. All 10 Admin pills fit without horizontal clipping at `≥ 1200px`.
  - **Detached Left Circular Utility Rail** (`72px` wide, sticky vertical column of `42px` circular icon buttons + bottom Sign Out button).
  - **Main Fluid Canvas**: Max-width `1400px` centered with generous breathing room (`18px`–`26px` padding).
- **Tablet & Mobile (< 1200px)**: Clean sticky top bar with menu drawer trigger, brand mark, search, theme toggle, notifications; zero horizontal overflow at `1024×768`, `768×1024`, and `375×812`.

## 7. Shape & elevation

- **Radius scale (4 deliberate tokens)**:
  - `--radius-sm: 8px` — badges, kbd tags, compact inline controls
  - `--radius-md: 14px` — inputs, form controls, nested list cards
  - `--radius-lg: 22px` — primary panels, smoked-graphite KPI modules, matte obsidian data cards
  - `--radius-pill: 9999px` — navigation pills, action buttons, circular rail icons, theme capsule, avatars
- **Elevation**: Clean 1px structural borders (`--border-default` on light, `rgba(255,255,255,0.10)` on obsidian/graphite); soft tactile shadow reserved for floating graphite telemetry cards over the map canvas and overlays/popovers (`--shadow-overlay`).

## 8. Motion

- **Durations**: `--dur-fast: 140ms`, `--dur-base: 200ms` · **Easing**: `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`
- **Rules**: Transition explicit properties only (`background-color`, `border-color`, `color`, `transform`, `opacity`, `width`). Never `transition: all`. Full `@media (prefers-reduced-motion: reduce)` support.

## 9. Iconography & imagery

- **Icon set**: Custom 24×24 crisp outline SVG icons in `apps/web/components/icons.tsx` (`strokeWidth="1.65"`).
- **Card jump indicator**: Circular obsidian `↗` (`ArrowUpRightIcon`) used strictly inside the signature smoked-graphite KPI/Supplier telemetry cards to drill into the linked ledger view (per user reference image).
- **Never**: Sparkle icons on AI controls, emoji as UI chrome, stock illustrations.

## 10. Components

- **Buttons**:
  - `.pf-btn-primary` — Solid Crimson Coral pill (for primary flow submits/CTAs) or `.pf-btn-obsidian` — Solid pitch-obsidian pill (for top-level toolbar actions like `Refresh` / `Export`).
  - `.pf-btn` — Clean pill-rounded neutral button with hairline border.
  - `.pf-btn-danger` — Outlined crimson destructive action.
  - `.pf-circle-btn` — `40px` circular obsidian or platinum icon button.
- **Surfaces**:
  - `.pf-panel` — Crisp rounded (`22px`) operational panel (`--bg-surface` + hairline border).
  - `.pf-card-graphite` — Matte smoked-graphite floating KPI module (`--surface-graphite`, white tabular figures, subtle top-sheen hairline border).
  - `.pf-card-obsidian` — Deep matte charcoal (`--surface-obsidian`) analytical card housing high-contrast dark tables and charts.
- **Theme switcher**: Dual-icon pill capsule (`Sun` / `Moon`) matching the reference top-right chrome, persisted in `localStorage` (`pf_theme`).

## 11. Voice & microcopy

- Direct, executive, verifiable procurement terminology (Purchase orders, Suppliers, Spend by category, Invoice match rate, Variance, Fair payable). No hype adjectives or LLM cliché names.

## 12. Platform notes

- Use `100dvh`/`min-h-dvh` (never `100vh`). Keep login & registration single-viewport at `1280×720` and `1440×900` with zero scroll. Maintain zero horizontal overflow across desktop (`1440×900`) and mobile (`390×844`).

## 13. Decision log

| Date | Decision | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-12 | Pivoted from *Archival Ledger* to **Quantix Obsidian & Coral** (`Plus Jakarta Sans` + `JetBrains Mono`, platinum canvas + smoked-graphite KPI modules + matte obsidian analytical panels + Crimson Coral accent, top pill nav + detached left circular icon rail) | User explicitly rejected the previous warm-paper archival ledger direction and provided the Quantix Procurement Dashboard photo as the exact target design direction | Retaining Archival Ledger with minor tweaks (rejected by user) |
| 2026-12-12 | Permitted subtle matte gradients inside smoked-graphite cards, supplier percentage column bars, and the obsidian CTA banner + circular `↗` drill-down triggers on dashboard telemetry cards | Directly matches the signature visual grammar of the user's reference photo while staying 100% free of purple AI-slop gradients and preserving WCAG AA contrast | Flat rectangles with no tonal depth (would miss the reference aesthetic) |
| 2026-12-12 | Rendered detached left circular rail items as `<button>` navigation shortcuts while keeping canonical `<Link>` items inside `<nav aria-label="Primary navigation">` | Delivers the exact top-bar + left-rail dual chrome from the reference photo while keeping screen-reader landmarks clean and preserving strict E2E link selectors | Duplicating `<a>` links in both rails (would cause ambiguous accessibility & Playwright strict-mode collisions) |
| 2026-12-12 | Retained 4-token radius scale (`8px`, `14px`, `22px`, `9999px`) expressed via CSS custom properties + mapped Tailwind utilities | `slop-audit.mjs` reports `radius-sprawl` (8 keys) because it counts CSS `var(--radius-*)` tokens and Tailwind `rounded-*` classes separately, though both reference the exact same 4 values | Removing Tailwind radius utilities |
| 2026-12-12 | Removed decorative regional map backdrop, synthetic sparklines, and synthetic monthly invoice weights; replaced with 100% factual Action Queue, interactive real Invoice Audit bar chart (deep-linking to `/three-way-match?invoice=<id>`), and real Budget Allocated/Used/Available utilization rows | User requested an even cleaner, gimmick-free UI where every chart and control carries real operational meaning and maximizes UX clarity | Keeping decorative map/sparklines for aesthetic resemblance |
| 2026-12-12 | Upgraded Login (`/`) and Workspace Registration (`/register`, `/setup`) from a lonely centered white card to an asymmetric Quantix Dual-Tone Split (`58%` Matte Obsidian interactive instrumentation stage × `42%` crisp Auth Desk on Login; `40%` Matte Obsidian Live Provisioning Blueprint × `60%` structured Setup Desk on Register), strictly single-viewport at `1280×720` and `1440×900` | User noted the entry screens felt flat and disconnected from the executive Quantix dashboard inside; bringing the Dual-Tone Obsidian & Coral visual grammar and a real interactive 3-Way Match specimen + live tenant provisioning blueprint creates an unmistakable, non-slop first impression | Generic centered auth card or SaaS marketing split with icon cards (both rejected as boilerplate) |
| 2026-12-12 | Set default initial theme to Light Mode (`data-theme="light"`) instead of automatically inheriting OS `prefers-color-scheme: dark` | User requested Light Mode (Platinum Canvas × Matte Obsidian instrumentation) as the default out-of-the-box experience while keeping manual Dark Mode toggle in `pf_theme` | Following OS dark preference on first load (caused users on dark OS to miss the default light platinum contrast) |
| 2026-12-12 | Shifted desktop top-nav + left-rail breakpoint from `1024px` to `1200px`, added WCAG AA+ obsidian telemetry chips (`.pf-graphite-chip`) on smoked-graphite KPI cards, constrained dashboard grids with `grid-cols-1` / `md:grid-cols-2 xl:grid-cols-12`, and moved Audit Copilot to the primary left column on `/three-way-match` | Live audit caught top-nav clipping & KPI text collision at `1024×768`, page-level table overflow at `375×812`, low contrast of bare coral text on mid-gray graphite, and vertical height imbalance on `/three-way-match` | Keeping 1024px horizontal top nav with hidden scroll (rejected: clipped Audit trail & Administration silently) |
