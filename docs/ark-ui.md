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

## Account shelf status

ARK-computed retailer status (**Active**, **At Risk**, **Past**, **Prospect**) is not HubSpot Customer Type. Logic lives in `src/lib/sources/account-status.ts` (paid orders on any channel; 90 / 150-day windows). UI uses **`AccountStatusBadge`** (`src/components/account-status-badge.tsx`)—a small color-coordinated capsule with ring; do not invent alternate badge styles for the same labels. Colors: **green** Active, **orange** At Risk, **red** Past, **yellow** Prospect.

## Leaflet map views

Every Leaflet map must call **`addMapViewResetControl`** from `src/lib/leaflet/map-view-reset.ts` right after the map and tile layer are created. That adds the circular-arrow **Reset map view** button in the **top-left**, stacked **under** Leaflet’s built-in **+ / −** zoom control.

Maps should use the `store-map` class on the map container so reset button styles in `globals.css` apply. Default view is `MAP_USA_DEFAULT_VIEW` unless the map needs a different home center/zoom—pass a custom `MapDefaultView` as the third argument.