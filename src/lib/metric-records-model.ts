import type { DirectoryStatus } from "@/lib/directory/types";
import type { ChannelKey, RegionKey } from "@/lib/sources/sales-overview-model";

export const METRIC_KEYS = [
  "missing-industry",
  "unclassified-orders",
  "total-revenue",
  "method-direct",
  "method-kehe",
  "method-dsd",
  "method-unfi",
  "channel-revenue",
  "channel-through",
  "lifetime",
  "total-customers",
  "key",
  "mature",
  "new",
  "at-risk",
  "past-customer",
  "health-type",
  "active-distributors",
  "distributor-industry",
  "past-distributor",
  "industry-accounts",
  "industry-revenue",
  "sku-revenue",
  "can-pods",
  "mix-pods",
  "extract-pods",
  "flakes-pods",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export type MetricRecordsRequest = {
  metric: MetricKey;
  region: RegionKey;
  from: string | null;
  to: string | null;
  channel: ChannelKey;
  partner: string | null;
  today: string;
  segment?: string | null;
};

export type CompanyRecord = {
  kind: "company";
  id: string;
  name: string;
  /** Page the name opens: the distributor page or the location page. */
  href?: string;
  industryType: string;
  state: string;
  channel: string;
  lastOrderDate: string;
  ytdRevenue: number;
  owner: string;
  hubspotId: string;
};

export type OrderRecord = {
  kind: "order";
  id: string;
  orderNumber: string;
  company: string;
  /** The order's HubSpot company (a location or a distributor), and the page its name opens. */
  companyId: string;
  companyHref?: string;
  date: string;
  amount: number;
  channel: string;
  hubspotId: string;
};

/** A location, or an account when `href` points to one, on the directory detail pages. */
export type LocationRecord = {
  kind: "location";
  id: string;
  name: string;
  /** Page the name opens. Defaults to the location page. */
  href?: string;
  status: DirectoryStatus | null;
  state: string;
  lastOrderDate: string;
  /** Orders and revenue in the selected period. */
  orders: number;
  revenue: number;
  /** Can PODs. */
  skus: number;
  /** Kava powder PODs (drink-mix flavors). The four POD counts are never added together. */
  mixPods: number;
  /** Kava extract / Kava flakes PODs: locations that bought it (1 or 0 for one location). */
  extractPods: number;
  flakesPods: number;
  /** Bought cans whose flavor was not reported; shown instead of 0 can PODs. */
  cansUnreported: boolean;
  hasOrdered: boolean;
  hubspotId: string;
};

export type SkuRecord = {
  kind: "sku";
  id: string;
  sku: string;
  name: string;
  lastOrderDate: string;
  /** Locations that ordered it in the last 90 days. */
  locations: number;
  revenue: number;
};

export type DrawerRecord = CompanyRecord | OrderRecord | LocationRecord | SkuRecord;

/** Any list the record drawer can show. */
export type DrawerResult =
  | { ok: true; kind: DrawerRecord["kind"]; rows: DrawerRecord[] }
  | { ok: false; message: string };

export type MetricRecordsResult =
  | { ok: true; kind: "company" | "order"; title: string; rows: Array<CompanyRecord | OrderRecord> }
  | { ok: true; kind: "location"; title: string; rows: LocationRecord[] }
  | { ok: false; message: string };

export function isMetricKey(value: string): value is MetricKey {
  return (METRIC_KEYS as readonly string[]).includes(value);
}
