import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { BuysThrough, DirectoryScope, DirectoryStatus } from "@/lib/directory/types";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-US");

export function formatMoney(value: number) {
  return money.format(value);
}

export function formatCount(value: number) {
  return count.format(value);
}

export function formatPct(value: number | null, digits = 1) {
  if (value == null) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatChange(value: number | null) {
  if (value == null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

export function formatDay(iso: string | null) {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function daysAgo(iso: string | null, asOf: string) {
  if (!iso) return null;
  const from = Date.parse(`${iso}T00:00:00Z`);
  const to = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

export function formatDaysAgo(iso: string | null, asOf: string) {
  const days = daysAgo(iso, asOf);
  if (days == null) return null;
  if (days === 0) return "today";
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** "Direct, DSD (Alabev)", or an empty string when nothing was bought. */
export function buysThroughLabel(value: BuysThrough) {
  return value.channels
    .map((channel) =>
      channel === "DSD" && value.dsdPartners.length
        ? `DSD (${value.dsdPartners.map((slug) => dsdPartnerBySlug(slug)?.label ?? slug).join(", ")})`
        : channel,
    )
    .join(", ");
}

/** Existing HubSpot Type wording, so the shared badge colors apply. */
export const STATUS_BADGE_TYPE: Record<DirectoryStatus, string> = {
  key: "Key Customer",
  mature: "Mature Customer",
  new: "New Customer",
  "at-risk": "At Risk Customer",
  past: "Past Customer",
};

export function periodNames(scope: DirectoryScope) {
  return {
    current: scope.periodLabel,
    prior: scope.compareFrom ? "prior year" : null,
  };
}

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type PodRow = {
  skusCarried: number;
  mixPods: number;
  extractPods: number;
  flakesPods: number;
  cansUnreported: boolean;
  canPodsOf: number;
  mixPodsOf: number;
};

export const CANS_UNREPORTED = "Carries cans (flavors not reported)";

/** Can PODs as "5 of 6", or the unreported-flavor note when its only cans had no flavor reported. */
export function canPodText(row: PodRow) {
  if (row.skusCarried === 0 && row.cansUnreported) return CANS_UNREPORTED;
  return `${formatCount(row.skusCarried)} of ${formatCount(row.canPodsOf)}`;
}

/** Kava powder PODs (drink-mix flavors) as "2 of 3". Never added to the other PODs. */
export function mixPodText(row: PodRow) {
  return `${formatCount(row.mixPods)} of ${formatCount(row.mixPodsOf)}`;
}

/** All four POD counts side by side, never added: "5 of 6 can · 2 of 3 Kava powder · 1 Kava extract · 0 Kava flakes PODs". */
export function podSummaryText(row: PodRow) {
  return `${canPodText(row)} can · ${mixPodText(row)} Kava powder · ${formatCount(row.extractPods)} Kava extract · ${formatCount(row.flakesPods)} Kava flakes PODs`;
}

/** The value for a Can PODs tile: the count, or "Carries cans" with the note as its detail. */
export function canPodTile(row: PodRow) {
  return row.skusCarried === 0 && row.cansUnreported
    ? { value: "Carries cans", note: "Flavors not reported" }
    : { value: canPodText(row), note: null };
}

/** "Single cans, 4-packs · Kava Powders", or null when nothing was bought. */
export function podDetail(row: { skuFormats: string[]; otherProducts: string[] }) {
  const parts = [row.skuFormats.join(", "), row.otherProducts.join(", ")].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
