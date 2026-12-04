import { parseDsdQuery } from "@/lib/sources/dsd-query";
import { parseSalesQuery, salesQueryString, type ChannelKey, type SalesQuery } from "@/lib/sources/sales-overview-model";

export const channelTitles: Record<ChannelKey, string> = {
  all: "Sales overview",
  direct: "Direct",
  kehe: "KEHE",
  dsd: "DSD",
  unfi: "UNFI",
};

export const channelDescriptions: Record<ChannelKey, string> = {
  all: "Shopify invoice view (sales to retailers and distributors). KEHE and DSD segments show sales through to stores. Revenue uses ship date; account health is retailer-only, as of today.",
  direct:
    "Retailers ordering from Leilo on leilosupply. KEHE, UNFI, and DSD invoices stay out, along with sample, POS, and merch tags. Independent and Regional Distributors stay out when HubSpot Industry Type says so.",
  kehe: "KEHE’s sales through to retailers, using shipped revenue. This is not Leilo’s invoice to KEHE. Fill rate is cases shipped divided by cases ordered.",
  dsd: "Retailer sales through DSD partners, from uploaded reports. This is not Leilo’s invoice to a distributor. Those Shopify orders stay on the All view.",
  unfi: "UNFI’s sales through to retailers, using the same data points as KEHE. This is not Leilo’s invoice to UNFI. The channel stays empty until a sales-through file is imported.",
};

const childChannels = ["direct", "dsd", "kehe", "unfi"] as const;

export function salesPath(channel: ChannelKey) {
  return channel === "all" ? "/sales" : `/sales/${channel}`;
}

/** Path encodes the channel. Query string keeps region, period, and the rest. */
export function salesHref(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  const next: SalesQuery = { ...query, ...patch };
  return `${salesPath(next.channel)}${salesQueryString(next)}`;
}

/** Segment filters are written to the address bar without a Next.js navigation. Read them at click time. */
export function locationSalesQuery(query: SalesQuery): SalesQuery {
  if (typeof window === "undefined") return query;
  const params = new URLSearchParams(window.location.search);
  const segment = params.get("segment") === "customer" ? "customer" : "industry";
  return { ...query, segment, segmentValue: params.get("segmentValue") ?? "" };
}

export function salesHrefLive(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  return salesHref(locationSalesQuery(query), patch);
}

export function salesChannelRedirect(
  channel: Exclude<ChannelKey, "all">,
  input: Record<string, string | string[] | undefined>,
) {
  if (channel === "dsd") {
    return salesHref(parseDsdQuery({ ...input, channel: "dsd" }).query);
  }
  const { query } = parseSalesQuery({ ...input, channel });
  return salesHref(query);
}

/** Old `/sales?channel=direct` bookmarks land on `/sales/direct`. */
export function salesRollupRedirect(input: Record<string, string | string[] | undefined>) {
  const raw = Array.isArray(input.channel) ? input.channel[0] : input.channel;
  if (!raw || raw === "all") return null;
  if (!childChannels.includes(raw as (typeof childChannels)[number])) return null;
  return salesChannelRedirect(raw as Exclude<ChannelKey, "all">, input);
}