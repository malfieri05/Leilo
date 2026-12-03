# Analytics UI — Stage 1 completion report (Sales Overview)

**Date:** 2026-12-03  
**Status:** Ready for **visual and functional review** — **do not start Stage 2** until approved.

---

## What shipped

Sales Overview at `/sales` — **Trends** section (and mix pie/list panels tied to overview data):

| Experience | Implementation |
| --- | --- |
| Multi-series charts (channel, SKU, product type) | `MultiSeriesTrendChart` — portaled tooltip, crosshair, interactive `ChartLegend` (toggle series), legend hover emphasis, MoM comparisons from existing bucket values |
| Accounts + at-risk trends | `TrendTrackPanel` → `RevenueTrendChart` — same tooltip/crosshair/focus; **Chart \| Table** `SlideToggle` unchanged |
| SKU / product type mix | `MixRevenuePanel` — **Pie \| List** `SlideToggle`; `IndustryPieChart` — legend hover + portaled tooltip, shared currency formatting |
| Filter transitions | Existing `ResultsFade` on sales body (unchanged ~180ms) |
| Empty states | `ChartEmpty` where charts have no points |

**Not in scope:** Channel tab files (`*-view.tsx`), data/SQL/sync, home page.

**Note:** Shared chart components also render on channel routes if visited (e.g. Direct trends). Stage 2 channel polish is still **gated** on this review.

---

## Files changed

| File | Role |
| --- | --- |
| `src/components/revenue-trend-chart.tsx` | Wired analytics foundation; consolidated `chart-format` / `chart-palette` |
| `src/components/industry-pie-chart.tsx` | Tooltips, `ChartEmpty`, `formatCurrency` |
| `src/components/trend-track-panel.tsx` | `ChartEmpty`, `formatMetricValue` in table |
| `src/components/analytics/chart-frame.tsx` | `forwardRef` for focus bounds |
| `src/components/analytics/chart-tooltip.tsx` | TS placement type fix |
| `src/components/analytics/use-chart-focus.ts` | Touch typing fix |
| `src/components/analytics/chart-palette.ts` | `fillClassToSwatch` |
| `src/components/analytics/revenue-trend-chart.test.ts` | `bucketChangeLabel` parity |

**Unchanged:** `sales-overview-trends.tsx` structure (still uses `Panel` + `MultiSeriesTrendChart` / `TrendTrackPanel` / `MixRevenuePanel`); `src/lib/sources/**`.

---

## Tests

```bash
npm test   # 157 pass, 0 fail
npm run build   # success
```

---

## Review checklist (product / design)

1. Open `/sales` with live HubSpot data — hover buckets on **Revenue by channel**; confirm tooltip position, crosshair, series breakdown, and % vs prior.
2. Toggle a series off in the legend; chart should empty gracefully or reflow.
3. **Total accounts** and **At-risk** — chart vs table toggle; keyboard ←/→ on chart (focus bar, tooltip updates).
4. **Mix** panels — pie vs list; hover legend rows for tooltip.
5. Change period (MTD → YTD) — fade should feel quick, no stuck tooltip (focus clears on data change for multi-series).
6. Compare KPI/method card totals to pre-change expectations (same DB).

---

## Known limitations / attention

1. **Tooltip** uses estimated size on first paint; may shift one frame — verify on dense series.
2. **Single-series** footer caption remains on `sm+` as secondary; primary detail is portaled tooltip when hovering/focusing.
3. **Channel tabs** inherit new chart chrome without tab-specific QA — hold Stage 2 until overview is signed off.
4. No new chart library; no drill-click on bars (per Stage 1 scope optional drills not enabled).

---

## Sign-off

- [ ] Visual / interaction approved on `/sales`
- [ ] Authorize Stage 2 (Direct → KEHE → DSD → UNFI tab pass)