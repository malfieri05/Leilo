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
  date: string;
  amount: number;
  channel: string;
  hubspotId: string;
};

export type MetricRecordsResult =
  | { ok: true; kind: "company" | "order"; title: string; rows: Array<CompanyRecord | OrderRecord> }
  | { ok: false; message: string };

export function isMetricKey(value: string): value is MetricKey {
  return (METRIC_KEYS as readonly string[]).includes(value);
}
