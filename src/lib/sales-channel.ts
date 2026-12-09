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
  all: "HubSpot #B- orders. Includes Direct plus invoices to KEHE, UNFI, and DSD. That is topline revenue. Does not include sales through KEHE, DSD, or UNFI. Those are #K-, #DSD-, and #U- orders on their own tabs, so they are not counted twice. A region filter shows store through on the KEHE, DSD, and UNFI cards instead of the warehouse invoice.",
  direct:
    "HubSpot #B- retailer orders, plus Rep Rally. Excludes invoices to KEHE and UNFI, DSD distributors, and sample, POS, and merch. Industry type is the HubSpot company industry_type.",
  kehe: "HubSpot #K- orders. Sales through KEHE to retailers. Not Leilo's invoice to KEHE. Those #B- invoices stay on Sales Overview and are not added here. Fill rate and DC stock status live on Fill Rate.",
  dsd: "HubSpot #DSD- orders. Sales through DSD partners to retailers. Not Leilo's invoice to a distributor. Those #B- invoices stay on Sales Overview and are not added here.",
  unfi: "HubSpot #U- orders. Sales through UNFI to retailers. Not Leilo's invoice to UNFI. Those #B- invoices stay on Sales Overview and are not added here.",
};

const childChannels = ["direct", "dsd", "kehe", "unfi"] as const;
const salesTabs = ["all", ...childChannels] as const;

export function salesPath(channel: ChannelKey) {
  return channel === "all" ? "/sales" : `/sales/${channel}`;
}

export function channelFromSalesPath(pathname: string): ChannelKey | null {
  if (pathname === "/sales") return "all";
  for (const channel of childChannels) {
    const href = `/sales/${channel}`;
    if (pathname === href || pathname.startsWith(`${href}/`)) return channel;
  }
  return null;
}

/** Sidebar tab target. Keeps region, period, and the other sales filters. Partner stays on DSD only. */
export function salesTabHref(pathname: string, search: string, target: ChannelKey) {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const input: Record<string, string> = {};
  params.forEach((value, key) => {
    input[key] = value;
  });
  const current = channelFromSalesPath(pathname) ?? "all";
  const { query } = parseSalesQuery({ ...input, channel: current });
  return salesHref(query, { channel: target, partner: target === "dsd" ? query.partner : null });
}

/** Other Sales Overview tabs, with the same filters, for idle prefetch. */
export function salesSiblingHrefs(pathname: string, search: string) {
  const current = channelFromSalesPath(pathname);
  if (!current) return [];
  return salesTabs.filter((channel) => channel !== current).map((channel) => salesTabHref(pathname, search, channel));
}

/** Path encodes the channel. Query string keeps region, period, and the rest. */
export function salesHref(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  const next: SalesQuery = { ...query, ...patch };
  return `${salesPath(next.channel)}${salesQueryString(next)}`;
}

/** Fill Rate / Inventory keeps KEHE fill math but stays on its own route. */
export function fillInventoryHref(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  const next: SalesQuery = { ...query, ...patch, channel: "kehe" };
  return `/fill-inventory${salesQueryString(next)}`;
}

export function fillInventoryHrefLive(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  return fillInventoryHref(locationSalesQuery(query), patch);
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