import type { ChannelPods } from "@/lib/sources/channel-pods";

/** KPI tile fields for the Can PODs and Drink-mix PODs tiles on the Sales pages. No React, so server and client both use it. */
export type PodMetric = {
  label: string;
  value: string;
  delta: string;
  tone: "flat";
  glyph: string;
  infoTip: string;
  /** Opens the POD list by location. `count` is the number of locations it lists. */
  pods: { metric: "can-pods" | "mix-pods"; count: number };
};

export const CAN_PODS_TIP =
  "Can PODs add up, across LOCATIONS, the can flavors each location bought on a paid line item in the selected period: one location carrying five flavors is five PODs. A variety pack counts every flavor in it. Cans with no flavor reported, samples and non-product lines count for nothing. What each line item counts as comes from the SKU crosswalk sheet. Never added to drink-mix PODs.";
export const MIX_PODS_TIP =
  "Drink-mix PODs add up, across LOCATIONS, the drink-mix flavors (Berry, Lemon Lime, Orange) each location bought on a paid line item in the selected period. Sticks and the Drink Mix Variety both count. Never added to can PODs.";

/** The Can PODs and Drink-mix PODs tiles, each opening its list by location. */
export function podMetrics(pods: ChannelPods): PodMetric[] {
  const fmt = (value: number) => value.toLocaleString("en-US");
  return [
    {
      label: "Can PODs",
      value: fmt(pods.canPods),
      delta: `Location × can flavor · ${fmt(pods.canLocations)} locations`,
      tone: "flat",
      glyph: "×",
      infoTip: CAN_PODS_TIP,
      pods: { metric: "can-pods", count: pods.locations },
    },
    {
      label: "Drink-mix PODs",
      value: fmt(pods.mixPods),
      delta: `Location × drink-mix flavor · ${fmt(pods.mixLocations)} locations`,
      tone: "flat",
      glyph: "×",
      infoTip: MIX_PODS_TIP,
      pods: { metric: "mix-pods", count: pods.locations },
    },
  ];
}
