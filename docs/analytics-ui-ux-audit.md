# Analytics UI/UX improvement audit

**Status:** Draft for review — no implementation authorized by this document.  
**Reference:** Shopify Admin Analytics (visual hierarchy, metric cards, chart tooltips, period/compare controls, information density).  
**Scope:** Frontend presentation and interaction only. Data models, SQL, HubSpot/Shopify sync logic, and read-model rebuilds are out of scope.

---

## 1. Executive summary

ARK (Leilo dashboard) is a **Next.js 16 + React 19 + TypeScript + Tailwind 4** app with a maturing **Sales** analytics surface and lighter, table-first analytics elsewhere. There is **no dedicated charting library** in `package.json`; revenue and mix visualizations are **hand-built SVG and CSS** (`revenue-trend-chart.tsx`, `industry-pie-chart.tsx`, `kehe-stock-chart.tsx`). **Leaflet** powers geographic views; **Mermaid** (and transitive **D3**) appears only for reference diagrams.

The Sales stack already mirrors several Shopify Analytics patterns: **sticky period/region filters**, **hero KPI cards with period-over-period deltas**, **chart/table toggles** (`SlideToggle`), and **in-chart hover with a summary strip** (not floating tooltips). Gaps versus Shopify include **no global comparison mode**, **inconsistent metric-card behavior across tabs**, **minimal cross-chart linking**, **two visual languages** (refined Sales vs default `Panel`), and a **home route that still shows mock KPIs and a placeholder bar chart** while live revenue lives under `/sales`.

**Recommendation:** Introduce a thin **“ARK Analytics” component layer** that wraps existing chart math and data types—do not replace the data pipeline. Standardize **metric cards, chart chrome, tooltips, empty states, and filter bars** before tab-by-tab polish.

---

## 2. Current-state assessment

### 2.1 Architecture (frontend)

| Layer | Location | Notes |
| --- | --- | --- |
| App router pages | `src/app/(dashboard)/**/page.tsx` | Server components fetch via `lib/sources/*`; client islands for filters and charts. |
| Channel shell | `sales-page.tsx`, `sales-channel-frame.tsx`, `sales-filters.tsx` | URL-driven `SalesQuery` (range, region, channel, custom dates). |
| Visualization | `src/components/revenue-trend-chart.tsx`, `industry-pie-chart.tsx`, etc. | Client components; no shared chart theme module beyond `sales-channel-theme.ts`. |
| Surfaces | `panel.tsx`, `kpi-card.tsx`, `globals.css` (`.ark-surface`, `.sales-table`) | `Panel` has `default` vs `refined`; KPI hero variants tied to channel accents. |
| Maps | `store-map.tsx`, `dsd-territory-map.tsx` | Leaflet + `addMapViewResetControl` per `docs/ark-ui.md`. |
| Docs / rules | `docs/ark-ui.md` | Mandates `SlideToggle`, `AccountStatusBadge`, map reset pattern. |

### 2.2 Data fidelity

- **Live B2B sales analytics** are concentrated in Sales Overview and channel tabs; sources are documented in `docs/revenue-truth.md`, `docs/sales-overview-trends.md`, and `docs/hubspot-ark-key.md`.
- **`/` (overview home)** still uses `lib/mock-data` for KPIs, weekly volume, and flavor mix (`src/app/(dashboard)/page.tsx`), with an explicit “Sample data” label. **`SourceRevenue`** is live.
- **UNFI** tab is structurally ready but often empty until `#U-` orders exist.

### 2.3 Maturity by area

| Maturity | Areas |
| --- | --- |
| **High** | Sales Overview + Direct / KEHE / DSD / UNFI — KPI sections, trends, mix panels, tier tables, TO/THROUGH flow, drill-down dialog for through retailers. |
| **Medium** | SPINS (KPI row + large tables), Finance (ROI calculator + resource cards), Customer service (kanban-style board, filters). |
| **Low / ops** | Tracking (lanes + tables), Promos (calendar matrix, no time-series charts), Leads (ranked tables), Sources (connection table), Map/Locator (geo, not time-series). |
| **Placeholder** | Home mock charts; some `ScaffoldPage` / team quota copy; pipeline/accounts pages (verify when implementing). |

---

## 3. Visualization inventory

### 3.1 Sales (primary analytics product)

| Route | Primary visuals | Data tables | Filters / controls |
| --- | --- | --- | --- |
| `/sales` (Overview) | Revenue tree KPIs (`SalesChannelKpiSection` + `KpiCard`), `MultiSeriesTrendChart` (channel, SKU, product type, at-risk), `IndustryPieChart` / mix panels, `SalesToThroughPanel`, tier bands, first-buy cards | Industry breakdown, tier accounts, method breakdown, mix SKU table (`sales-overview-mix-sku-table.tsx`) | `SalesFilters`: period (MTD, YTD, YTD vs LY, custom, all), region, segment; sticky chrome |
| `/sales/direct` | Multi-series trends (revenue + at-risk), `DirectRevenueTrack`, industry pie, leaders table | SKU/POD breakdowns, leaders | Same sales query + channel frame |
| `/sales/kehe` | `KeheTrendPanels`, stock heat-style table + `KeheStockChart` (grouped bars + line history) | Leaders, stock status grid, breakdown | Same + stock-specific copy |
| `/sales/dsd` | `DsdTrendPanels`, `DsdTerritoryMap` (Leaflet) | Partners, leaders, POD/breakdown | Partner filter (`dsd-partner-filter.tsx`) |
| `/sales/unfi` | Same patterns as KEHE (through-focused); mirrors structure when data exists | POD/breakdown | Same |

**Legacy redirects:** `/direct`, `/kehe`, `/dsd`, `/unfi` redirect into `/sales/*` with query preserved (`sales-channel.ts`).

### 3.2 Other dashboard routes

| Route | Charts / graphs | Metric cards | Tables / density |
| --- | --- | --- | --- |
| `/` | Placeholder flex bar chart (mock); flavor progress bars (mock) | `KpiCard` ×4 (mock) | `SourceRevenue` (live) |
| `/spins` | None — KPI row only | 4× `KpiCard` | Coverage grid, competitor comparison, item/brand rank tables |
| `/finance` | None — numeric ROI projection grid in calculator | Implicit in calculator outputs | Resource link cards |
| `/customer-service` | None | Count in chrome | Stage columns, ticket cards, detail drawer |
| `/tracking` | None | Lane totals in panel actions | POS / sample / LTL tables |
| `/promos` | Month grid / colored cells (`promo-calendar-months.tsx`) | `PromoFilterStats` (inline counts) | Matrix, agenda list |
| `/leads` | None | — | Ranked opportunity tables |
| `/map`, `/locator` | Leaflet markers / clusters | — | Door list, search |
| `/sources` | None | — | Connection table (HubSpot highlighted row) |
| `/skus` | None | — | SKU master table |
| `/reference/business-structure` | Mermaid diagram | — | — |

### 3.3 Shared chart components (implementation detail)

| Component | Type | Interactions |
| --- | --- | --- |
| `RevenueTrendChart` | SVG column + trend polyline | Hover/focus bucket → caption bar; embedded 3-stat summary grid |
| `MultiSeriesTrendChart` | SVG stacked columns | Legend; hover bucket → total + per-series values in footer strip |
| `IndustryPieChart` | CSS `conic-gradient` donut | Legend row hover dims other slices |
| `KeheStockChart` | SVG grouped bars + `HistoryLines` (simple line) | DC `SlideToggle`, SKU `<select>` — **no hover tooltips** on stock bars |
| Home weekly chart | DIV height bars | Native `title` attribute only |

### 3.4 Charting / visualization dependencies

| Package | Role in app |
| --- | --- |
| **None declared for charts** | All time-series and mix charts are custom. |
| `leaflet` | Store map, DSD territory map, locator-related map views |
| `mermaid` | Reference diagrams only (`mermaid-diagram.tsx`) |
| **Transitive D3** | Via Mermaid lockfile; not used directly by app charts |

**Implication:** Shopify-like polish (smooth crosshair, shared scales, annotations) must be built in React/SVG/CSS or added as **one** vetted library later—avoid multiple chart stacks.

---

## 4. Reusable UI components and design tokens

### 4.1 Layout and chrome

- **`Panel`** — `default` (older uppercase actions) vs **`refined`** (rounded-2xl, pill period chip). Sales-heavy pages prefer `refined`.
- **`KpiCard`** — `default` / `hero`, optional share bar, channel `accent`, tones `up` | `down` | `flat` (green `#2f6b4f`, `hibiscus`, muted).
- **`SalesSection` / `SalesInset` / `SalesContentAside`** — narrative grouping on overview.
- **`ScrollRegion`** — wide tables with shadow fade.
- **`SlideToggle`** — canonical segmented control (`docs/ark-ui.md`).
- **`InfoTip`**, `SourceInfoLink`, `HubSpotSyncInfoTip` — three tooltip patterns (inline hover, portal link, portal rich text).

### 4.2 Brand tokens (`globals.css`, `docs/leilo.md`)

- Palette: `--sky`, `--gold`, `--slate`/`heading`, `--cream`/`sand`/`paper`, `--hibiscus` (sale/down).
- **Semantic aliasing:** `--lagoon` → slate (bars often `fill-lagoon`), `--lime` → sky (focus rings).
- **Channel theming:** `src/lib/sales-channel-theme.ts` — per-channel hero gradients, chips, bar colors, filter card classes (`.sales-filter-chrome-*`).
- **Surfaces:** `.ark-surface` (lift on hover) vs `.ark-surface-flat` (no lift) — used inconsistently outside Sales.

### 4.3 Tables

- **`.sales-table`** — uppercase micro-headers, tabular nums class `.tabular`.
- SPINS / tracking / promos often use **one-off** table classes (no `sales-table`).

### 4.4 Formatting

- `lib/format/money.ts` and inline `Intl.NumberFormat` in chart components (duplication risk).

---

## 5. Interactions today

### 5.1 Filtering and time

| Pattern | Where | Behavior |
| --- | --- | --- |
| URL query state | Sales, SPINS, Promos, Customer service | `router.push` with `scroll: false`; prefetch on filter intent |
| Period presets | Sales | MTD, YTD, YTD vs last year, custom range, all time |
| Region | Sales | Nationwide / CA / Southeast (documented exceptions for TO vs THROUGH) |
| Compare label | Sales | `compareLabel` in filters when prior period exists |
| SPINS | Report kind, weeks, scope, dump | `SpinsFilters` + `SlideToggle` rows |
| Promos | Year, month, channel, view (calendar/matrix/agenda) | `PromosFilters` |

**Gap vs Shopify:** No unified **“Compare to: previous period / previous year”** control visible on every chart; comparison is wired for KPI deltas and some series but not surfaced as a global analytics control.

### 5.2 Chart hover and tooltips

- **Sales trends:** Hover updates **footer caption** inside chart card (Shopify uses floating tooltip + crosshair). Keyboard-focusable buckets (`role="button"`).
- **Pie mix:** Legend-driven highlight; donut does not accept pointer hit targets on slices.
- **Maps:** Popup on marker click; filter/search on store map and DSD map.
- **No chart brushing, zoom, or drill-to-filter** (e.g. clicking a bar does not change global period).

### 5.3 Drill-down

- **Through retailers:** `ThroughRetailersButton` → modal loads `loadThroughRetailersAction` (server action), filterable table — strongest drill-down pattern in app.
- **Revenue tree:** Method cards link to channel routes via `salesHref`.
- **Accounts:** Links to `/accounts?filter=...` from overview enrichment.
- **Most tables:** Row-level navigation is rare; leaders are display-only.

---

## 6. Inconsistencies (visual and behavioral)

1. **Two dashboard dialects:** Sales uses `refined` panels, channel chrome, and custom SVG charts; SPINS/Tracking/Promos use default `Panel` and generic tables without shared KPI/chart frame.
2. **Home vs Sales:** Mock analytics on `/` undermines trust; live storytelling starts at `/sales`.
3. **Tooltip systems:** `InfoTip` (CSS group-hover), portaled tips, chart footer captions, and browser `title` on placeholders — four patterns.
4. **KpiCard deltas:** Sales uses real prior-period tones; SPINS uses `tone="flat"` for all four summary cards.
5. **Hover physics:** `.ark-surface:hover` lifts cards globally; dense Sales grids can feel “bouncy” on non-clickable panels (flat variant mitigates only where applied).
6. **Color semantics:** Trend “up” green `#2f6b4f` is hardcoded in charts and KPIs; channel purple/gold live beside token `--sky` / `--gold`.
7. **Chart empty states:** Copy is consistent on Sales trends; KEHE stock and multi-series charts vary in verbosity.
8. **Accessibility:** Charts expose `<title>`/aria on SVG; pie is `role="img"` only; no shared **visible** tooltip for screen reader parity on hover details.
9. **Responsive charts:** Fixed `viewBox` width 720px scales via CSS; dense month labels truncate via `shortBucketLabel` — behavior differs from Shopify’s adaptive x-axis.

---

## 7. Recommended shared component architecture

Proposed **presentation-only** module layout (names illustrative):

```
src/components/analytics/
  metric-card.tsx          # Facade over KpiCard + standard slots (title, value, delta, sparkline?)
  metric-grid.tsx          # Responsive grid + loading skeleton
  chart-frame.tsx          # Border, padding, title row, period chip, optional actions
  chart-tooltip.tsx        # Portaled or anchored tooltip (single implementation)
  chart-legend.tsx         # Series swatches + keyboard roving tabindex
  chart-empty.tsx          # Shared empty / partial data messaging
  period-control-bar.tsx   # Extracted patterns from SalesFilters / SpinsFilters (not business logic)
  compare-badge.tsx        # “vs prior period” / “vs LY” chip
  data-table.tsx           # Extends .sales-table + sort affordances (visual only; sort can wire later)
  index.ts                 # Public exports for pages
```

**Principles:**

- **Adapters, not rewrites:** `RevenueTrendChart` / `MultiSeriesTrendChart` become implementations behind `ChartFrame` + `TimeSeriesColumns` props (`TrendPoint[]`, `TrendSeries[]` unchanged).
- **Tokens first:** Chart colors resolve through `channelAccent` + a new `chartSeriesPalette` array (stop duplicating `SERIES_FILL` in chart file).
- **One tooltip primitive:** Replace ad hoc footers optionally, but keep footer-as-summary for mobile (Shopify often does both).
- **Server/client boundary unchanged:** Pages still fetch in RSC; analytics components accept serializable props only.

---

## 8. Proposed Shopify-inspired design standards (ARK brand)

Adapt Shopify Analytics principles to Leilo tokens — **not a visual clone**.

| Shopify pattern | ARK interpretation |
| --- | --- |
| Metric cards with large value + % change | Keep `KpiCard` hero; standardize delta format (`+12%` vs prior), optional subtle sparkline using existing bucket data |
| Neutral chart background, clear gridlines | Already present; tighten to 1px `line` at 12–16% opacity, reduce stacked bar corner radius for density |
| Hover: vertical guide + tooltip | Add optional crosshair line in SVG; portaled tooltip with period label, total, series breakdown |
| Consistent date control in header | Sticky bar: period + compare + region; match height/padding across Sales and SPINS |
| Information density | Prefer **chart/table toggle** (already have) over separate pages; default to chart on wide, table on narrow optional later |
| Color discipline | Series colors from channel palette + 2–3 neutrals; reserve `hibiscus` for negative delta only |
| Loading | Use `ResultsFade` / Suspense boundaries consistently (Sales chrome already Suspense-heavy) |

**Typography:** Keep `font-display` (Manrope) for headline metrics, Inter for labels — aligns with Shopify’s “big number, small label” hierarchy.

**Motion:** 150–200ms opacity/width transitions (already on pie and bars); avoid lift hover on non-interactive chart frames.

---

## 9. Recommended interaction specifications

### 9.1 Metric cards

- **Structure:** Label (11px uppercase or 12px medium), value (tabular, 2xl–4xl), delta line (semantic color), optional footnote (period label).
- **Interaction:** Clickable cards only when navigation exists (revenue tree); otherwise `pointer-events` neutral and **no** hover lift.
- **Comparison:** When `prior` missing, show “No prior period” not a flat zero delta.

### 9.2 Time-series charts (column / stacked)

- **Pointer:** Hover bucket highlights all series in that bucket; show crosshair at `centerX`.
- **Tooltip content:** Bucket label, total, each series name + value (currency or count), MoM vs prior bucket when available (reuse `summarize()` logic).
- **Keyboard:** Arrow keys move active bucket; Enter optional drill hook (future).
- **Touch:** First tap selects bucket; second tap could open drill menu (future).

### 9.3 Mix / composition

- **Pie / donut:** Add invisible SVG paths or split conic into focusable segments OR keep legend-primary but add **slice tooltips** on hover for parity with Shopify donut charts.
- **List default:** Remember list view for accessibility; pie as enhancement.

### 9.4 Tables

- Sticky header on vertical scroll inside `ChartFrame` height limits.
- Right-align numeric columns; use `.tabular` everywhere.
- Optional mini-bar in cell for share columns (tier tables already show revenue concentration).

### 9.5 Global analytics chrome

- **Filter persistence:** URL remains source of truth (already).
- **“Last updated”** from sync metadata on Sources (surface on Sales sticky bar as secondary text — data already in connections).

---

## 10. Tab-by-tab implementation roadmap

Phases are **UI-only**. Each phase should ship with visual regression checks on real data (staging DB), not mocks.

### Phase 0 — Foundation (cross-cutting)

- Publish `analytics/*` primitives; migrate `KpiCard`/`Panel` usage behind facades without changing props from pages initially.
- Unify tooltip; document in `docs/ark-ui.md`.
- Add `chartSeriesPalette` and replace inline fill class arrays.
- Disable `.ark-surface:hover` lift on `ark-surface-flat` chart shells explicitly.

### Phase 1 — Sales cluster (highest client value)

1. **Sales Overview** — Chart tooltip/crosshair; align all trend panels to `ChartFrame`; metric grid on overview stat strip inside `RevenueTrendChart`.
2. **Direct** — Same chart chrome; industry section pie hit targets.
3. **KEHE** — Bring `KeheStockChart` up to Sales interaction spec (hover + legend); heat table visual alignment with `sales-table`.
4. **DSD** — Trend panels + map legend consistency; partner filter in sticky bar.
5. **UNFI** — Mirror KEHE when data lands (no logic change).

### Phase 2 — Competitive & finance analytics

6. **SPINS** — Refined panels, KPI deltas where prior dump exists, optional small trend if week-over-week stored later (**data may require backend series — flag as dependency**; until then, improve table density and filters only).
7. **Finance** — Calculator output as metric cards; align resource cards to `ark-surface-flat`.

### Phase 3 — Operations & growth

8. **Customer service** — Summary KPI row (open count, median age) from existing board data; unify filter bar with `SlideToggle`.
9. **Tracking / Promos / Leads** — Table and filter consistency; promos calendar color tokens from sheet legend (centralize swatches).
10. **Home `/`** — Remove or quarantine mock block; redirect narrative to Sales Overview or embed live rollup KPIs only (**product decision**).

### Phase 4 — Geo & reference

11. **Map / Locator** — Popup styling shared with chart tooltip; density controls.
12. **Reference diagrams** — Keep Mermaid separate from analytics system.

---

## 11. Potential technical risks

| Risk | Mitigation |
| --- | --- |
| **Bundle size** if adding Recharts/Visx | Stay on SVG components until a clear gap (e.g. brush, zoom); if adopting one lib, tree-shake and lazy-load per route. |
| **Hydration mismatch** on charts | Charts already client-only; keep date formatting in UTC/site TZ documented (`America/New_York` in sources status). |
| **Performance** with 36-month series | Existing bucket logic in `trend-buckets`; UI must not add re-render storms (memoize layout). |
| **Duplicate formatters** | Consolidate money/count format for charts and tables. |
| **Accessibility regression** | Any new tooltip must pair with `aria-live` polite region for keyboard users. |
| **Scope creep into data** | SPINS “trend lines” need historical snapshots — treat as backend phase, not UI-only. |
| **Channel color collisions** | DSD and “all” both use sky — document in palette when stacking series. |
| **Vercel SSR** | No change to data fetching; client chart bundle stays on client boundaries. |

---

## 12. Success criteria (for approval gate)

Before implementation sign-off, stakeholders should confirm:

1. Sales Overview is the **canonical** analytics entry (home page strategy).
2. **Single chart tooltip pattern** is acceptable on desktop and mobile.
3. **No new chart library** in Phase 0–1 unless SVG effort exceeds estimate.
4. SPINS and Finance **table-first** improvements are sufficient until time-series data exists.
5. Brand remains Leilo (sky/cream/slate), not Shopify green.

---

## 13. Appendix — file reference map

| Concern | Primary files |
| --- | --- |
| Time-series charts | `src/components/revenue-trend-chart.tsx`, `trend-track-panel.tsx`, `sales-overview-trends.tsx` |
| Mix / pie | `industry-pie-chart.tsx`, `mix-revenue-panel.tsx`, `industry-chart-slices.ts` |
| KPIs | `kpi-card.tsx`, `sales-channel-kpi-section.tsx` |
| Filters | `sales-filters.tsx`, `spins-filters.tsx`, `promos-filters.tsx` |
| Channel theme | `lib/sales-channel-theme.ts`, `globals.css` (sales-filter-chrome-*) |
| Drill-down | `through-retailers-dialog.tsx`, `sales-to-through-panel.tsx` |
| Maps | `store-map.tsx`, `dsd-territory-map.tsx` |
| UI policy | `docs/ark-ui.md` |
| Trend semantics | `docs/sales-overview-trends.md` |

---

*End of audit. Awaiting review and approval before code changes.*