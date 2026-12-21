# ARK UI patterns

## Toggles and segmented controls

Use **`SlideToggle`** from `src/components/slide-toggle.tsx` for every multi-option toggle in the dashboard (filters, chart/table switches, map modes, etc.). Do not roll one-off pill buttons with `bg-heading` active states or custom borders.

`SlideToggle` provides:

- Sliding paper thumb on a soft track (`bg-heading/[0.06]`)
- Lime focus ring on the thumb
- `role="tablist"` / `role="tab"` and `aria-selected`
- Uppercase 11px labels with consistent padding

Example:

```tsx
import { SlideToggle } from "@/components/slide-toggle";

<SlideToggle
  label="Revenue view"
  value={mode}
  options={[
    { id: "chart", label: "Chart" },
    { id: "table", label: "Table" },
  ]}
  onChange={setMode}
/>
```

For boolean on/off (not a segmented pick), use a pattern already in the repo or add a dedicated component—still match token colors and motion, not ad hoc styles.

## Account type badge

The badge is **customer type** — the HubSpot company property **Type**, stored as `customer_type`. It is not computed from ship dates. UI uses **`AccountStatusBadge`** (`src/components/account-status-badge.tsx`)—a small color-coordinated capsule with ring; do not invent alternate badge styles for the same labels. Colors: **green** Key, New, and Mature Customer; **orange** At Risk Customer; **red** Past Customer and Past Distributor; **yellow** Prospect and Prospect – Distributor; **neutral** for every other stored value. A blank Type shows no badge.

## Leaflet map views

Every Leaflet map must call **`addMapViewResetControl`** from `src/lib/leaflet/map-view-reset.ts` right after the map and tile layer are created. That adds the circular-arrow **Reset map view** button in the **top-left**, stacked **under** Leaflet’s built-in **+ / −** zoom control.

Maps should use the `store-map` class on the map container so reset button styles in `globals.css` apply. Default view is `MAP_USA_DEFAULT_VIEW` unless the map needs a different home center/zoom—pass a custom `MapDefaultView` as the third argument.

## Analytics charts (Stage 0 foundation)

Shared presentation primitives live in `src/components/analytics/`. Stage 1+ wires these into existing SVG charts **without** new data queries.

| Export | Use |
| --- | --- |
| `GroupedBarChart` | Side-by-side bars per bucket for 2 series on one dollar axis (distributor page). Pair it with a Chart / Table toggle. |
| `ChartFrame` | Bordered chart well inside a `Panel`; use `ark-surface-flat` behavior — **do not** rely on hover lift on chart shells. |
| `ChartTooltip` | Single portaled tooltip; parent supplies formatted values and comparison strings from existing chart summaries. |
| `ChartCrosshair` | Vertical SVG guide at bucket `centerX`. |
| `ChartLegend` | Interactive series list; `aria-pressed` reflects visibility. |
| `ChartEmpty` / `ChartLoading` | Empty and skeleton states — no fabricated metrics. |
| `useChartFocus` | Pointer, keyboard, and touch bucket focus. |
| `chart-format` | Currency/count display — same strings as legacy trend charts. |
| `chart-palette` | Series `fill-*` classes via `channelTrendFillClass`. |

**Chart vs table:** Keep the existing **`SlideToggle`** pattern in `TrendTrackPanel` and `MixRevenuePanel` (`Chart` / `Table`, `Pie` / `List`). Do not add parallel tables or new SQL.

**Motion:** Tooltip opacity ~100ms; bar transitions ≤200ms; respect `motion-reduce`. Fast filter changes should clear focus rather than stack animations.

**Tooltips:** Parents pass comparison text when already computed (e.g. MoM from `summarize()`). The tooltip layer must not compute revenue.

See `docs/analytics-ui-implementation-spec.md` for stages and the Stage 1 visual approval gate before channel tabs.

## Page heads

One row holds the page title and its controls, so the first numbers start near the top.

| Export | Use |
| --- | --- |
| `PageHead` (`src/components/page-head.tsx`) | Title on the left, controls on the right. Extra controls go in the same row as children. A form that opens under the row goes in `below`. |
| `HeadSelect` | A dropdown sized for that row (DSD distributor, rep, chain industry). |
| `PageNote` (`src/components/page-note.tsx`) | Moves a page explanation into the info tip next to the title. It draws nothing where it is placed. |

Pages with region and period filters get all of this from `SalesFilters`. Do not add explanation banners above the first numbers, or section titles that repeat the page title. Warnings a person must act on stay visible on the page.


## CSV on every table

`Panel`, `SalesInset` and the list dialogs mark themselves with `data-csv` and hold a `TableCsv` button (`src/components/table-csv.tsx`). It shows only while the box has a table, and writes that table exactly as it is on screen. A table outside those boxes needs both by hand. Lists that are split into pages use `ListCsv`, which exports every row that matches the filters with the columns that are showing.
