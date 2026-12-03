# Future work: executive home overview

**Status:** Deferred — **not** part of the Analytics UI implementation program.  
**Related:** [analytics-ui-implementation-spec.md](./analytics-ui-implementation-spec.md) (Sales remains the canonical live analytics entry during the program).

---

## Current state

Route: `/` (`src/app/(dashboard)/page.tsx`).

- **Live:** `SourceRevenue` (ordering-method revenue from synced sources).
- **Mock / sample:** KPI cards, weekly case volume bar chart, and flavor mix bars from `lib/mock-data`, with an on-page “Sample data” label.

This split can confuse executives who land on home expecting Shopify-style live analytics while the real Sales Overview lives at `/sales`.

---

## Product intent (future phase)

Provide a **credentialed executive landing** that:

1. Shows **only live** metrics tied to the same read models as Sales Overview (no mock series).
2. Uses the **analytics component system** (`chart-frame`, standardized KPIs, tooltips) once shipped for Sales.
3. Answers “How are we doing this month?” in one screen — top-line revenue, mix by channel, and one trend sparkline or chart — without duplicating the full Sales Overview depth.
4. Keeps deep analysis on `/sales` and channel tabs (drill paths unchanged).

---

## Suggested content (illustrative — requires product sign-off)

| Block | Data source (existing) | Notes |
| --- | --- | --- |
| Hero KPIs | Same aggregates as Sales Overview summary for default period (e.g. MTD) | Must reuse loaders, not new SQL |
| Channel split | Method card revenues | Link each card to `/sales/{channel}` |
| Trend snippet | Single series from overview trend buckets | Reuse `TrendPoint[]` builder |
| Sync health | `listSources()` summary | Optional secondary strip |

---

## Explicit non-goals for the future phase

- Replacing Sales Overview or changing HubSpot classification.
- New chart libraries without the same bar as the main analytics program.
- Removing workspace links or renaming primary nav without a separate IA review.

---

## Recommended trigger to start this phase

- Stage 1–2 of the analytics implementation spec are **shipped and stable**.
- Stakeholder request for a dedicated executive landing **or** decision to retire mock blocks on `/`.

Until then: **do not redirect `/` to `/sales`** and **do not remove** the sample block without a replacement executive story.

---

*Placeholder document for roadmap planning only.*