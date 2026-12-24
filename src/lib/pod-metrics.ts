import type { ChannelPods } from "@/lib/sources/channel-pods";

/** KPI tile fields for the four POD tiles on the Sales pages. No React, so server and client both use it. */
export type PodMetric = {
  label: string;
  value: string;
  delta: string;
  tone: "flat";
  infoTip: string;
  /** Opens the POD list by location. `count` is the number of locations it lists. */
  pods: { metric: PodMetricKey; count: number };
};

export type PodMetricKey = "can-pods" | "mix-pods" | "extract-pods" | "flakes-pods";

export const CAN_PODS_TIP =
  "Can PODs add up, across LOCATIONS, the can flavors each location bought on a paid line item in the selected period: one location carrying five flavors is five PODs. A variety pack counts every flavor in it. Cans with no flavor reported, samples and non-product lines count for nothing. What each line item counts as comes from the SKU crosswalk sheet. Never added to the other PODs.";
export const MIX_PODS_TIP =
  "Kava powder PODs add up, across LOCATIONS, the drink-mix flavors (Berry, Lemon Lime, Orange) each location bought on a paid line item in the selected period. Sticks and the Drink Mix Variety both count; bulk kava powder does not. Never added to the other PODs.";
export const EXTRACT_PODS_TIP =
  "Kava extract PODs count the LOCATIONS that bought any Kava Extract product (crosswalk Product Type) on a paid line item in the selected period: one per location. Samples and non-product lines count for nothing. Never added to the other PODs.";
export const FLAKES_PODS_TIP =
  "Kava flakes PODs count the LOCATIONS that bought any Kava Flakes product (crosswalk Product Type) on a paid line item in the selected period: one per location. Samples and non-product lines count for nothing. Never added to the other PODs.";

/** Can, Kava powder, Kava extract and Kava flakes PODs, in that order, each opening its list by location. */
/** Can and Kava powder PODs only: the DSD and KEHE tiles leave out extract and flakes. */
export function canAndPowderPodMetrics(pods: ChannelPods): PodMetric[] {
  return podMetrics(pods).filter((metric) => metric.pods.metric === "can-pods" || metric.pods.metric === "mix-pods");
}

export function podMetrics(pods: ChannelPods): PodMetric[] {
  const fmt = (value: number) => value.toLocaleString("en-US");
  return [
    {
      label: "Can PODs",
      value: fmt(pods.canPods),
      delta: `Location × can flavor · ${fmt(pods.canLocations)} locations`,
      tone: "flat",
      infoTip: CAN_PODS_TIP,
      pods: { metric: "can-pods", count: pods.locations },
    },
    {
      label: "Kava powder PODs",
      value: fmt(pods.mixPods),
      delta: `Location × drink-mix flavor · ${fmt(pods.mixLocations)} locations`,
      tone: "flat",
      infoTip: MIX_PODS_TIP,
      pods: { metric: "mix-pods", count: pods.locations },
    },
    {
      label: "Kava extract PODs",
      value: fmt(pods.extractPods),
      delta: "One per location",
      tone: "flat",
      infoTip: EXTRACT_PODS_TIP,
      pods: { metric: "extract-pods", count: pods.extractPods },
    },
    {
      label: "Kava flakes PODs",
      value: fmt(pods.flakesPods),
      delta: "One per location",
      tone: "flat",
      infoTip: FLAKES_PODS_TIP,
      pods: { metric: "flakes-pods", count: pods.flakesPods },
    },
  ];
}
