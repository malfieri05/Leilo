# Analytics UI — implementation mini-spec

**Status:** Stage 2 complete on Direct, KEHE, DSD, and UNFI. Stage 3 (SPINS / Finance) is not started.  
**Parent doc:** [analytics-ui-ux-audit.md](./analytics-ui-ux-audit.md)  
**Out of scope (this program):** Home `/` redesign — see [executive-home-overview-future.md](./executive-home-overview-future.md).

---

## 1. Objective

Deliver a **Shopify Analytics–inspired** interaction and presentation layer on top of ARK’s existing **Leilo** brand, **URL-driven filters**, and **HubSpot-grounded sales read models**—without changing how revenue is calculated, classified, or stored.

**Pilot:** `/sales` (Sales Overview).  
**Wave 1 roll-out:** `/sales/direct`, `/sales/kehe`, `/sales/dsd`, `/sales/unfi` (structure and empty states preserved for UNFI).  
**Wave 2:** SPINS, Finance, then operational areas (tracking, promos, customer service, leads) — **visual standards only** where there are no charts yet.

---

## 2. Hard constraints (non-negotiable)

| Constraint | Enforcement |
| --- | --- |
| Financial calculations & classifications | Touch only `src/components/**` and presentation CSS. **Do not edit** `src/lib/sources/**` query logic except re-exports of format helpers if split for UI. |
| Data layer | No schema, SQL, sync, API, or rebuild changes. |
| Data truth | No mock metrics, fabricated series, or demo placeholders on Sales routes. |
| Brand | Use existing CSS variables (`--sky`, `--cream`, `--heading`, channel accents in `sales-channel-theme.ts`). No Shopify green clone. |
| Charts | Extend **existing SVG** in `revenue-trend-chart.tsx` and siblings. New npm chart lib **only** with written justification in a follow-up spec. |
| Abstraction | One small `analytics/` folder; facades wrap current components—no deep inheritance trees. |
| Filters | Keep `SalesQuery` URL behavior (`sales-filters.tsx`, `salesHref`) unchanged. |
| Home | **No** redirect or redesign of `src/app/(dashboard)/page.tsx` in this program. |

---

## 3. Component foundation (create vs modify)

### 3.1 New files (`src/components/analytics/`)

| File | Responsibility | Notes |
| --- | --- | --- |
| `chart-frame.tsx` | Title slot, period chip, optional actions row, bordered chart well, `data-loading` attribute hook | Composes with existing `Panel` **or** replaces inner chart wrapper only (keep `Panel` titles for now). |
| `chart-tooltip.tsx` | **Single** portaled tooltip: position from pointer/clientX, clamp to viewport, `role="tooltip"`, `pointer-events-none` | Used by all SVG charts in this program. |
| `chart-crosshair.tsx` | Vertical line in SVG coordinates + optional horizontal guide | Driven by shared focus state. |
| `chart-legend.tsx` | Series list with click to hide/show series, hover to emphasize, keyboard roving `tabIndex` | Wraps multi-series charts first; pie uses simplified variant. |
| `chart-empty.tsx` | Standard empty / partial copy + optional “Sync HubSpot” link pattern | Reuses existing messages, no new claims. |
| `chart-loading.tsx` | Skeleton bars/legend inside `chart-frame` | Used when parent passes `isPending` from `useTransition` (optional prop). |
| `chart-format.ts` | `formatCurrency`, `formatCount`, `compactCurrency`, `compactCount` | **Move** implementations from `revenue-trend-chart.tsx` without changing output strings for same inputs. |
| `chart-palette.ts` | `seriesFillClass`, channel-aware series colors | Consolidate `SERIES_FILL` + `channelTrendFillClass` usage. |
| `use-chart-focus.ts` | Shared state: `activeIndex`, pointer X, keyboard nav, touch tap, `onLeave` | Used by `RevenueTrendChart` and `MultiSeriesTrendChart`. |
| `index.ts` | Public exports | Keeps import paths stable. |

**Explicitly not in foundation:** generic “data table” framework, global compare engine, or new filter bar (Sales filters stay as-is).

### 3.2 Modify (presentation only)

| File | Change |
| --- | --- |
| `revenue-trend-chart.tsx` | Wire `use-chart-focus`, crosshair, floating tooltip, transitions; keep `summarize` / `buildLayout` / `buildStackedLayout` math **in place** (or extract to `revenue-trend-layout.ts` **without** changing outputs). Deprecate footer-only caption as primary feedback (may remain as mobile fallback). |
| `trend-track-panel.tsx` | Wrap chart in `chart-frame`; pass loading from transition if wired from parent. |
| `sales-overview-trends.tsx` | All `MultiSeriesTrendChart` instances use new chrome + interactions. |
| `industry-pie-chart.tsx` | Interactive legend via `chart-legend`; optional segment hit targets (SVG mask or pointer regions); same slice colors from `industry-chart-slices.ts`. |
| `mix-revenue-panel.tsx` | `chart-frame` + legend pattern for pie mode. |
| `kpi-card.tsx` | Add `interactive?: boolean` — when false, no hover lift (delegate to class on wrapper). Sales hero cards unchanged visually except motion policy. |
| `sales-channel-kpi-section.tsx` | Ensure revenue-tree cards keep existing navigation; no new calculations. |
| `direct-view.tsx`, `kehe-view.tsx`, `dsd-view.tsx`, `unfi-view.tsx` | Consume updated trend/mix components; **UNFI:** golden empty states via `chart-empty`. |
| `kehe-stock-chart.tsx` | Stage 1b: same tooltip/crosshair on grouped bars + `HistoryLines` (no stock SQL changes). |
| `direct-revenue-track.tsx`, `dsd-trend-panels.tsx`, `kehe-trend-panels.tsx` | Inherit via `TrendTrackPanel` only. |
| `results-fade.tsx` | Tune duration/easing for filter changes (presentation). |
| `globals.css` | Tooltip z-index (`≥` map tips), crosshair stroke token, `.chart-well` background if needed. |
| `docs/ark-ui.md` | Document `chart-tooltip`, legend behavior, and “no hover lift on chart frames”. |

### 3.3 Do not modify (in this program)

- `src/lib/sources/**` (overview, trend-buckets, channel rollups, UNFI/KEHE readers)
- `src/app/(dashboard)/page.tsx` (home mock block)
- HubSpot sync, cron, persist, rebuild
- `through-retailers-dialog.tsx` **logic** (may restyle modal shell in Wave 2)

---

## 4. Implementation sequence

### Stage 0 — Foundation (authorize separately)

**Goal:** Ship shared primitives with **unit tests** on format/layout **parity** (no page wiring).

1. Add `chart-format.ts`, `chart-palette.ts` — copy functions from `revenue-trend-chart.tsx`; add tests asserting same strings for fixed inputs.
2. Add `use-chart-focus.ts` + `chart-tooltip.tsx` + `chart-crosshair.tsx`.
3. Add `chart-frame.tsx`, `chart-empty.tsx`, `chart-loading.tsx`, `chart-legend.tsx`.
4. Update `docs/ark-ui.md` with analytics section.
5. **Gate:** PR review of primitives only; no Sales page diff yet.

### Stage 1 — Pilot: Sales Overview

**Goal:** All trend and mix charts on `/sales` meet interaction spec.

1. Refactor `RevenueTrendChart` / `MultiSeriesTrendChart` to use foundation (behavior upgrade).
2. Update `sales-overview-trends.tsx` + `IndustryPieChart` / `MixRevenuePanel` on overview sections.
3. Wire `ResultsFade` / optional `isPending` on filter transition (client boundary in `sales-page.tsx` already exists — pass transition state if minimal change).
4. KPI section: disable spurious `ark-surface` lift on non-clickable chart panels.
5. Preserve **chart/table** toggles via existing `SlideToggle` in `TrendTrackPanel` / `MixRevenuePanel` — no new tables or queries.
6. **Gate:** Acceptance criteria §7.1 + regression §8.
7. **STOP — Visual approval gate (§12):** Present Stage 1 for product/design review before any channel tab work.

### Stage 2 — Channel tabs (Direct → KEHE → DSD → UNFI)

**Prerequisite:** Written approval after Stage 1 visual/functional review.

**Order:** direct → kehe → dsd → unfi (UNFI last for empty-state QA).

1. Each `*-view.tsx` uses shared components only; no duplicated SVG.
2. `KeheStockChart` interaction parity (1b).
3. Verify partner filter + territory map **unchanged** behavior (map stays Leaflet; no chart lib).
4. **Gate:** §7.2 per channel + full Sales query matrix §8.2.

### Stage 3 — SPINS & Finance (visual standards)

**Goal:** Align panels, KPIs, tables — **no new time-series** unless data already exists.

1. SPINS: `Panel` → refined variant where appropriate; KPI row uses standardized metric facade; tables use `.sales-table` conventions.
2. Finance: calculator output blocks use `chart-frame`-like metric rows (not necessarily charts).
3. **Gate:** §7.3.

### Stage 4 — Operational polish (optional backlog)

Customer service chrome, tracking panels, promos stats row — shared typography, `SlideToggle`, empty states. **No new charts** without data approval.

---

## 5. Interaction requirements (normative)

### 5.1 Pointer (desktop)

| Behavior | Requirement |
| --- | --- |
| Floating tooltip | Smooth positioning (RAF-clamped, no jitter); offset 12px; flip above/below to **avoid clipping** and **not obscure** the active bucket/crosshair. Consistent currency/count formatting via `chart-format`. Show series dots + labels + values; include comparison text when the parent supplies prior-bucket or MoM strings from existing summaries — never compute new financial logic in the tooltip layer. |
| Crosshair | **Vertical** line at bucket `centerX`; 1px `stroke-line` or `stroke-sky/40`; visible while a bucket is focused. |
| Bar highlight | Active bucket: full opacity + slight scale or brighter fill (`fill-lagoon` vs `fill-lagoon/55` retained or tuned). |
| Inactive buckets | Dim to ~65–80% opacity when another bucket focused. |
| Legend hover | Emphasize matching series; dim others (stacked chart). |
| Legend click | Toggle series visibility; recompute stacked layout from **same** `TrendSeries[]` input (client-side filter only). |
| Click-through | **Allowed** where data already supports navigation (see §5.4). |
| Mouse leave | Clear focus unless keyboard locked focus. |

### 5.2 Keyboard

| Key | Behavior |
| --- | --- |
| `Tab` | Enter chart; focus first bucket or legend. |
| `←` / `→` | Move `activeIndex` between buckets. |
| `Enter` | Trigger drill action when defined for chart type. |
| `Escape` | Clear focus / close tooltip state. |
| Legend | Roving tabindex; `Space` toggles series. |

### 5.3 Touch

| Gesture | Behavior |
| --- | --- |
| Tap bar/bucket | Set focus + show tooltip (sticky until tap outside). |
| Second tap on focused bucket | Drill action if configured. |

### 5.4 Drill-down matrix (existing data only)

| Surface | Action | Target |
| --- | --- | --- |
| Revenue tree method cards | Already implemented | `salesHref` channel routes |
| Through retailers count | Already implemented | `ThroughRetailersButton` modal |
| Stacked channel chart — series “Direct” click optional | **Stage 1 optional** | Navigate to `/sales/direct` with current query |
| Stacked channel chart — bucket click | **Stage 1 optional** | None if no spec’d target; prefer **toggle table view** in `TrendTrackPanel` |
| Pie slice / row | **Stage 1** | No route drill unless row links already exist in table below |
| UNFI empty chart | No drill | Show `chart-empty` only |

**Rule:** No drill may trigger a new server query shape; modals may only use existing actions (e.g. `loadThroughRetailersAction`).

### 5.5 Filter transitions (animation quality)

- Prefer **immediate** focus and tooltip response on hover/keyboard; decorative motion stays **≤200ms**.
- On `router.push` from `SalesFilters`, use existing `ResultsFade` with **short** opacity ease (~150–200ms); respect `motion-reduce: transition-none`.
- Rapid filter changes must not stack competing animations — clear chart focus on data swap; avoid remounting charts via `key` unless focus reset requires it.
- Bar height updates: **≤200ms** ease-out; skip transform-based “bounce” effects.

### 5.6 Accessibility

- Tooltip content mirrored in `aria-live="polite"` region when bucket focus changes via keyboard.
- SVG retains `<title>` summary; focused bucket exposes `aria-label` (existing pattern).
- Legend toggles expose `aria-pressed` on series buttons.

---

## 6. Visual design standards

### 6.1 Chart well (`chart-frame`)

- Background: `bg-paper` inside `rounded-xl border border-line/85`.
- Padding: `px-2 pt-4 pb-1 sm:px-4` (match current trend chart).
- Gridlines: horizontal dashed `stroke-line` at 65% opacity; max 3–4 ticks (unchanged logic).
- Typography: bucket labels `text-[10px] font-medium`; tooltip title `text-sm font-semibold text-heading`, values `tabular-nums`.

### 6.2 Tooltip card

- `rounded-lg border border-line bg-paper shadow-[0_12px_32px_rgba(15,23,42,0.12)]`.
- Min width 160px; max width 280px.
- Series rows: 6px color dot + label + right-aligned value.

### 6.3 Metric cards (`KpiCard`)

- Keep hero gradient per `channelAccent`.
- Delta colors: up `#2f6b4f`, down `hibiscus`, flat `muted` (unchanged).
- Non-interactive analytics panels: `ark-surface-flat` + **`interactive={false}`** to suppress lift.

### 6.4 Motion

- Bar/fill transitions: 150–200ms ease-out.
- Tooltip: fade 100ms; no spring physics.
- Pie conic: 200ms background transition (existing).

### 6.5 Series colors

- Resolve via `chart-palette.ts` → `channelTrendFillClass` first, then fallback palette (same order as today’s `SERIES_FILL`).
- Do not introduce new channel hues.

---

## 7. Acceptance criteria

### 7.1 Stage 1 — Sales Overview (`/sales`)

- [ ] Every `MultiSeriesTrendChart` on overview shows crosshair + floating tooltip on hover and keyboard focus.
- [ ] Mix panels (`IndustryPieChart`) support legend emphasize + at least one keyboard path to read slice values.
- [ ] Filter change (MTD ↔ YTD ↔ region) does not change KPI **values** for a fixed DB snapshot (manual or automated snapshot test).
- [ ] `docs/sales-overview-trends.md` semantics unchanged — UI does not alter bucket definitions.
- [ ] Lighthouse/accessibility: no new critical a11y violations on `/sales` (manual axe spot-check).
- [ ] No regression in `ThroughRetailers` flow from overview-linked views.

### 7.2 Stage 2 — Each channel tab

- [ ] Trend panels match overview interaction spec.
- [ ] **UNFI:** With zero through revenue, charts show `chart-empty` without errors; layout matches KEHE/DSD structure.
- [ ] KEHE stock chart shows tooltips on SKU bars when data present.
- [ ] DSD map and partner filter unchanged functionally.

### 7.3 Stage 3 — SPINS & Finance

- [ ] SPINS KPI row visually aligned with Sales metric spacing; numbers unchanged for same dump/query.
- [ ] Finance calculator numeric output unchanged for default template inputs (golden values in test or manual checklist).

### 7.4 Stage 0 — Foundation

- [ ] `chart-format` tests pass vs copied baseline strings.
- [ ] Tooltip portal does not clip inside `overflow-x-auto` parents (uses `document.body`).

---

## 8. Regression testing requirements

### 8.1 Automated

| Area | Test |
| --- | --- |
| Chart format | New `src/components/analytics/chart-format.test.ts` (or extend `sales-charts.test.ts`) — currency/count compact rules. |
| Layout parity | Optional snapshot of `buildLayout` output coordinates for fixed `TrendPoint[]` **before/after** refactor (same numbers). |
| Existing source tests | `npm test` (`src/lib/sources/*.test.ts`) must stay green — **no edits** to those tests for math changes (there should be none). |

### 8.2 Manual QA matrix (Sales)

Run against **real** staging/prod DB with HubSpot synced:

| Query | Routes |
| --- | --- |
| MTD / YTD / YTD vs LY / All time | `/sales`, each channel |
| Custom range (≥2 months) | `/sales` trends bucket labels |
| California / Southeast | Overview channel chart + Direct restriction |
| DSD partner filter | `/sales/dsd` |

**Checks:** KPI totals match pre-upgrade screenshots or exported CSV if available; trend bucket sums reconcile with table view in `TrendTrackPanel`; tooltip value equals table row for focused bucket.

### 8.3 Visual

- Compare before/after screenshots at 1280×800 and 390×844 for `/sales` trend section.
- Verify `motion-reduce` disables bar transitions.

### 8.4 Performance

- No visible jank when 36 monthly buckets (all-time mode); profile one interaction if needed.

---

## 9. Dependencies and technical risks

| Item | Risk | Mitigation |
| --- | --- | --- |
| Portal tooltip vs sticky filters | z-index stacking | Tooltip z-index > sticky sales filter (`z-40`); document in `globals.css`. |
| SSR / hydration | Client-only charts | Keep `"use client"` boundaries; no random IDs in tooltip position. |
| Stacked series toggle | Layout edge cases | Filter series client-side; if all hidden, show `chart-empty`. |
| Legend + color accessibility | Low contrast dimming | Minimum 24% mix on dimmed slices (match pie today). |
| Click drill ambiguity | UX noise | Only implement drills listed in §5.4; default Enter = noop on overview charts. |
| Bundle size | New hooks | No chart library; tree-shake `analytics/` exports. |
| SPINS trends in future | Data not in DB | Stage 3 explicitly **no** fabricated trends. |
| Home mock confusion | User trust | Documented in separate future doc; Sales remains canonical analytics. |

**Dependencies:** None external. Requires dev/staging DB with HubSpot backfill for meaningful manual QA.

---

## 12. Final product requirements (approved)

1. **Tooltip quality** — Polished, stable positioning; consistent formatting; clear series identification; comparison values when the chart already provides them; never clip or block the focused data.
2. **Animation quality** — Subtle and responsive; interaction beats decoration; fast filter changes must not feel sluggish or unstable.
3. **Chart/table consistency** — Where a chart has a table today, keep or add an obvious **SlideToggle** chart/table control (`TrendTrackPanel`, `MixRevenuePanel` pattern). No new tables or queries.
4. **Visual approval gate** — After **Stage 1 (Sales Overview)** only: pause implementation and deliver a review build before Direct, KEHE, DSD, or UNFI.

---

## 10. Authorization checklist (before Stage 0 coding)

- [ ] Product approves drill-down scope in §5.4 (optional channel clicks).
- [ ] Engineering approves file list §3.1–3.2.
- [ ] QA agrees to manual matrix §8.2.
- [ ] Design accepts tooltip/crosshair visuals in §6.

---

## 11. File impact summary

**New:** `src/components/analytics/*` (10 files), optional `chart-format.test.ts`, `docs/ark-ui.md` update, `docs/executive-home-overview-future.md` (already separate).

**Touched in Stage 1–2:**  
`revenue-trend-chart.tsx`, `trend-track-panel.tsx`, `sales-overview-trends.tsx`, `industry-pie-chart.tsx`, `mix-revenue-panel.tsx`, `kpi-card.tsx`, `sales-channel-kpi-section.tsx`, `sales-overview-view.tsx` (minimal), `results-fade.tsx`, `globals.css`, channel `*-view.tsx`, `kehe-stock-chart.tsx`.

**Untouched:** `src/lib/sources/**`, sync/cron, home page, database schema.

---

*End of mini-spec. Await explicit “authorize Stage 0” before opening implementation PRs.*