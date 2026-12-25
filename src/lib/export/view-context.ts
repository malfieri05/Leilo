import { statusWords } from "@/lib/directory/distributor-list";
import { parseDistributorFilters } from "@/lib/directory/params";
import { DIRECTORY_STATUS_LABELS, DISTRIBUTOR_KIND_LABELS } from "@/lib/directory/types";
import { parseRetailerMapFilters } from "@/lib/retailer-map-filters";
import { parseReorderFilters } from "@/lib/reorder/model";
import { GAP_TYPE_LABELS, parseGapFilters } from "@/lib/pod-gaps/model";
import { parseNcFilters } from "@/lib/new-customers/model";
import { pageMetaFor } from "@/lib/page-meta";
import { parsePromoQuery } from "@/lib/sources/promo-model";
import { parseSalesQuery, periodSlug } from "@/lib/sources/sales-overview-model";
import { parseSpinsQuery } from "@/lib/sources/spins-model";

const REGION_LABEL: Record<string, string> = {
  nationwide: "Nationwide",
  california: "California",
  southeast: "Southeast",
};

const RANGE_LABEL: Record<string, string> = {
  mtd: "MTD",
  ytd: "YTD",
  qtd: "QTD",
  all: "All time",
  custom: "Custom",
};

export function searchRecord(search: string): Record<string, string> {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const record: Record<string, string> = {};
  params.forEach((value, key) => {
    record[key] = value;
  });
  return record;
}

export function slugPart(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "all";
}

export function viewExportParts(pathname: string, search: string) {
  const input = searchRecord(search);
  const page = pathname === "/accounts" && input.level === "locations" ? "Locations" : pageMetaFor(pathname).title;
  if (pathname === "/spins") {
    const query = parseSpinsQuery(input);
    return { page, region: query.scope, period: `${query.weeks}w` };
  }
  if (pathname === "/promo-calendar") {
    const query = parsePromoQuery(input);
    const period = query.month === "all" ? String(query.year) : `${query.year}-${String(query.month).padStart(2, "0")}`;
    return { page, region: query.channel, period };
  }
  if (pathname === "/chain-accounts") {
    return { page, region: input.industry?.trim() || "all", period: "current" };
  }
  if (pathname === "/customer-service") {
    return { page, region: input.pipeline === "dtc" ? "dtc" : "b2b", period: "current" };
  }
  if (pathname === "/accounts/enrichment") {
    return { page, region: input.filter || input.view || "all", period: "current" };
  }
  if (pathname === "/reorder-radar") return { page, region: parseReorderFilters(input).region, period: "today" };
  if (pathname === "/pod-gaps") return { page, region: parseGapFilters(input).region, period: "today" };
  if (pathname === "/new-customers") {
    const filters = parseNcFilters(input);
    return { page, region: filters.region, period: `last-${filters.days}-days` };
  }
  if (usesSalesFilters(pathname)) {
    const { query, period } = parseSalesQuery(input);
    return { page, region: query.region, period: periodSlug(query), periodLabel: period.label, query };
  }
  return { page, region: "all", period: "current" };
}

export function viewFilterSummary(pathname: string, search: string) {
  const input = searchRecord(search);
  const bits: string[] = [];
  if (pathname === "/spins") {
    const query = parseSpinsQuery(input);
    bits.push(`Report ${query.report}`, `${query.weeks} weeks`, `Scope ${query.scope}`);
    return bits.join(" · ");
  }
  if (pathname === "/promo-calendar") {
    const query = parsePromoQuery(input);
    bits.push(`Year ${query.year}`, query.month === "all" ? "All months" : `Month ${query.month}`, `Channel ${query.channel}`);
    return bits.join(" · ");
  }
  if (pathname === "/retailer-map") {
    const filters = parseRetailerMapFilters(input);
    bits.push(filters.customerTypes.map((type) => DIRECTORY_STATUS_LABELS[type]).join(", ") || "No customer types");
    if (filters.industry !== "all") bits.push(`Industry type ${filters.industry}`);
    if (filters.region !== "all") bits.push(`State ${filters.region}`);
    if (filters.ordered !== "all") bits.push(`Ordered in the last ${filters.ordered} days`);
    return bits.join(" · ");
  }
  if (pathname === "/dsd-map") return "DSD territories";
  if (pathname === "/chain-accounts") {
    bits.push(input.industry?.trim() ? `Industry ${input.industry}` : "All industries");
    if (input.zero === "1") bits.push("$0 accounts included");
    return bits.join(" · ");
  }
  if (pathname === "/customer-service") {
    bits.push(input.pipeline === "dtc" ? "DTC Support" : "B2B Support");
    return bits.join(" · ");
  }
  if (pathname === "/lead-gen") {
    const { query, period } = parseSalesQuery(input);
    bits.push(REGION_LABEL[query.region] ?? query.region, RANGE_LABEL[query.range] ?? period.label);
    if (input.competitor) bits.push(`Competitor ${input.competitor}`);
    if (input.leadState) bits.push(`State ${input.leadState}`);
    if (input.leadIndustry) bits.push(`Industry ${input.leadIndustry}`);
    return bits.join(" · ");
  }
  if (pathname === "/accounts") {
    const { query, period } = parseSalesQuery(input);
    const level = input.level === "locations" ? "locations" : "accounts";
    bits.push(level === "locations" ? "Locations" : "Accounts", REGION_LABEL[query.region] ?? query.region, period.label);
    for (const bit of directoryFilterBits(input, level)) bits.push(`${bit.label} ${bit.value}`);
    return bits.join(" · ");
  }
  if (pathname === "/pod-gaps") {
    const filters = parseGapFilters(input);
    bits.push(REGION_LABEL[filters.region], "As of today");
    if (filters.q) bits.push(`Search ${filters.q}`);
    if (filters.channel.length) bits.push(`Channel ${filters.channel.join(", ")}`);
    if (filters.owner) bits.push(`Owner ${filters.owner}`);
    if (filters.state) bits.push(`State ${filters.state}`);
    if (filters.industry.length) bits.push(`Industry type ${filters.industry.join(", ")}`);
    if (filters.partner.length) bits.push(`DSD partner ${filters.partner.join(", ")}`);
    if (filters.gap.length) bits.push(filters.gap.map((type) => GAP_TYPE_LABELS[type]).join(", "));
    if (filters.show === "all") bits.push("Past customers included");
    return bits.join(" · ");
  }
  if (pathname === "/reorder-radar") {
    const filters = parseReorderFilters(input);
    bits.push(REGION_LABEL[filters.region], "As of today");
    if (filters.q) bits.push(`Search ${filters.q}`);
    if (filters.channel.length) bits.push(`Channel ${filters.channel.join(", ")}`);
    if (filters.owner) bits.push(`Owner ${filters.owner}`);
    if (filters.state) bits.push(`State ${filters.state}`);
    if (filters.industry.length) bits.push(`Industry type ${filters.industry.join(", ")}`);
    if (filters.partner.length) bits.push(`DSD partner ${filters.partner.join(", ")}`);
    if (filters.age !== "recent") bits.push(filters.age === "past" ? "Past customers only" : "Past customers included");
    return bits.join(" · ");
  }
  if (pathname === "/new-customers") {
    const filters = parseNcFilters(input);
    bits.push(REGION_LABEL[filters.region], `Last ${filters.days} days`);
    if (filters.channel.length) bits.push(`Channel ${filters.channel.join(", ")}`);
    if (filters.owner) bits.push(`Owner ${filters.owner}`);
    if (filters.state) bits.push(`State ${filters.state}`);
    if (filters.industry.length) bits.push(`Industry type ${filters.industry.join(", ")}`);
    if (filters.partner.length) bits.push(`DSD partner ${filters.partner.join(", ")}`);
    return bits.join(" · ");
  }
  if (pathname === "/distributors") {
    const { query, period } = parseSalesQuery(input);
    bits.push(REGION_LABEL[query.region] ?? query.region, period.label);
    for (const bit of distributorFilterBits(input)) bits.push(`${bit.label} ${bit.value}`);
    return bits.join(" · ");
  }
  if (usesSalesFilters(pathname)) {
    const { query, period } = parseSalesQuery(pathname === "/sales/dsd" ? { ...input, channel: "dsd" } : input);
    bits.push(REGION_LABEL[query.region] ?? query.region, period.label);
    if (pathname === "/sales/dsd" && query.partner) bits.push(`Partner ${query.partner}`);
    if (query.segmentValue) bits.push(`${query.segment} ${query.segmentValue}`);
    if (input.store) bits.push("One store");
    if (pathname === "/my-accounts" && input.rep) bits.push(input.rep === "all" ? "All reps" : `Rep ${input.rep}`);
    return bits.join(" · ");
  }
  if (pathname === "/accounts/enrichment" && (input.filter || input.view)) {
    bits.push(input.view === "raw" ? "Raw accounts" : `Filter ${input.filter}`);
    return bits.join(" · ");
  }
  return "Current view";
}

/** Readable list of the active directory filters, from the raw URL params. */
export function directoryFilterBits(input: Record<string, string | string[] | undefined>, level: "accounts" | "locations") {
  const text = (key: string) => {
    const value = input[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const bits: { label: string; value: string }[] = [];
  if (text("q")) bits.push({ label: "Search", value: text("q") });
  if (text("status")) bits.push({ label: "Status", value: text("status").split(",").join(", ") });
  if (text("industry")) bits.push({ label: "Industry type", value: text("industry").split(",").join(", ") });
  if (text("through")) bits.push({ label: "Buys through", value: text("through").split(",").join(", ") });
  if (text("state")) bits.push({ label: "State", value: text("state").toUpperCase() });
  if (text("owner")) bits.push({ label: "Owner", value: text("owner") });
  if (text("lastOrder")) bits.push({ label: "Last order within", value: `${text("lastOrder")} days` });
  if (text("lastFrom") || text("lastTo")) {
    bits.push({ label: "Last order", value: `${text("lastFrom") || "any"} to ${text("lastTo") || "any"}` });
  }
  if (level === "accounts" && text("structure")) {
    bits.push({ label: "Structure", value: text("structure") === "multi" ? "Multi-location" : "Single store" });
  }
  if (level === "locations" && text("account")) bits.push({ label: "Account", value: "One account" });
  if (text("overdue") === "1") bits.push({ label: "Reorder timing", value: "Overdue" });
  return bits;
}

/** Readable list of the /distributors filters. Status is always listed, because it defaults to Active. */
export function distributorFilterBits(input: Record<string, string | string[] | undefined>) {
  const filters = parseDistributorFilters(input);
  const bits = [{ label: "Status", value: statusWords(filters.status) || "all" }];
  if (filters.q) bits.push({ label: "Search", value: filters.q });
  if (filters.kind.length) {
    bits.push({ label: "Type", value: filters.kind.map((kind) => DISTRIBUTOR_KIND_LABELS[kind]).join(", ") });
  }
  if (filters.state) bits.push({ label: "State / territory", value: filters.state });
  if (filters.owner) bits.push({ label: "Owner", value: filters.owner });
  return bits;
}

function usesSalesFilters(pathname: string) {
  return (
    pathname === "/sales" ||
    pathname.startsWith("/sales/") ||
    pathname === "/stock-status" ||
    pathname === "/accounts" ||
    pathname === "/distributors" ||
    pathname === "/my-accounts" ||
    pathname === "/lead-gen" ||
    pathname === "/finance"
  );
}
