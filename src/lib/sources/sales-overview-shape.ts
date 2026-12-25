import { lookupAccountStatus, type AccountStatusLookup } from "@/lib/sources/account-status";
import { isDirectDistributorIndustry } from "@/lib/sources/direct-model";
import {
  productFamilies,
  productFamily,
  type ProductFamily,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import type { AccountName, IndustryRow, MethodCard, MethodStatus } from "@/lib/sources/sales-overview";

type SqlRow = Record<string, unknown>;

export function buildMethods(methodRows: SqlRow[], everRows: SqlRow[], query: SalesQuery, period: ResolvedPeriod): MethodCard[] {
  const ever = new Map(everRows.map((row) => [text(row.ordering_method), num(row.orders)]));
  const labels = ["Direct", "DSD", "KEHE", "UNFI"] as const;
  return labels.map((label) => {
    const matched = methodRows.filter((row) => matchesMethod(row, label, query.region));
    const revenue = matched.reduce((sum, row) => sum + num(row.revenue), 0);
    const orders = matched.reduce((sum, row) => sum + num(row.orders), 0);
    const inView = matched.reduce((sum, row) => sum + num(row.in_view), 0);
    const priorRevenue = period.compareFrom ? matched.reduce((sum, row) => sum + num(row.prior_revenue), 0) : null;
    return {
      label,
      revenue,
      orders,
      priorRevenue,
      share: null,
      status: methodStatus(label, query.region, orders, inView, ever.get(label) ?? 0),
    };
  });
}

function matchesMethod(row: SqlRow, label: MethodCard["label"], _region: SalesQuery["region"]) {
  if (label === "Direct") {
    return text(row.ordering_method) === "Direct" && text(row.direction) === "direct" && !row.exclude_from_direct;
  }
  return text(row.ordering_method) === label && text(row.direction) === "to";
}

function methodStatus(
  label: MethodCard["label"],
  region: SalesQuery["region"],
  orders: number,
  inView: number,
  ever: number,
): MethodStatus {
  if (label !== "Direct" && region !== "nationwide") {
    if (orders > 0) return "ready";
    if (inView > 0) return "none-in-period";
    return "none-landed";
  }
  if (orders > 0) return "ready";
  if (ever === 0) return "none-landed";
  if (inView === 0) return "none-in-view";
  return "none-in-period";
}

export function unclassifiedInPeriod(methodRows: SqlRow[], period: ResolvedPeriod) {
  if (!period.from) {
    return methodRows
      .filter((row) => text(row.ordering_method) === "Unclassified")
      .reduce((sum, row) => sum + num(row.in_view), 0);
  }
  return methodRows
    .filter((row) => text(row.ordering_method) === "Unclassified")
    .reduce((sum, row) => sum + num(row.orders), 0);
}

export function unclassifiedRevenueInPeriod(methodRows: SqlRow[], _period: ResolvedPeriod) {
  return methodRows
    .filter((row) => text(row.ordering_method) === "Unclassified")
    .reduce((sum, row) => sum + num(row.revenue), 0);
}

export function unclassifiedPriorRevenue(methodRows: SqlRow[], period: ResolvedPeriod) {
  if (!period.compareFrom) return 0;
  return methodRows
    .filter((row) => text(row.ordering_method) === "Unclassified")
    .reduce((sum, row) => sum + num(row.prior_revenue), 0);
}

export function foldLines(skuRows: SqlRow[]) {
  const bySku = new Map<string, { sku: string; revenue: number; skuCode: string | null; titles: string[] }>();
  for (const row of skuRows) {
    const skuCode = text(row.sku);
    const title = text(row.title);
    const key = skuCode || title || "No SKU";
    const current = bySku.get(key) ?? { sku: skuCode || title || "No SKU", revenue: 0, skuCode: skuCode || null, titles: [] };
    current.revenue += num(row.revenue);
    if (title) current.titles.push(title);
    bySku.set(key, current);
  }
  const skus = [...bySku.values()]
    .map((item) => ({ sku: item.sku, revenue: item.revenue, family: familyOf(item) }))
    .sort((a, b) => b.revenue - a.revenue || a.sku.localeCompare(b.sku));
  const totals = new Map<ProductFamily, number>(productFamilies.map((family) => [family, 0]));
  for (const item of skus) totals.set(item.family, (totals.get(item.family) ?? 0) + item.revenue);
  return {
    skus: skus.map((item) => ({ sku: item.sku, revenue: item.revenue })),
    families: productFamilies.map((family) => ({ family, revenue: totals.get(family) ?? 0 })),
    lineRevenue: skus.reduce((sum, item) => sum + item.revenue, 0),
  };
}

function familyOf(item: { skuCode: string | null; titles: string[] }) {
  return productFamily(item.skuCode, item.titles.join(" "));
}

export function mergeIndustry(
  accountRows: SqlRow[],
  revenueRows: SqlRow[],
  blank: { total: number; names: AccountName[] },
  statusLookup: AccountStatusLookup,
): IndustryRow[] {
  const blankNames = blank.names.map((account) => ({
    ...account,
    accountStatus: lookupAccountStatus(statusLookup, account),
  }));
  const blankBlock = { total: blank.total, names: blankNames };
  const revenueByType = new Map(revenueRows.map((row) => [text(row.industry), num(row.revenue)]));
  const seen = new Set<string>();
  const merged: IndustryRow[] = [];
  for (const row of accountRows) {
    const type = text(row.industry);
    seen.add(type);
    merged.push({
      type: type || "Needs a type",
      accounts: num(row.accounts),
      revenue: revenueByType.get(type) ?? 0,
      share: 0,
      blankNames: type ? [] : blankBlock.names,
      blankTotal: type ? 0 : blankBlock.total,
    });
  }
  for (const [type, revenue] of revenueByType) {
    if (seen.has(type) || revenue <= 0) continue;
    merged.push({
      type: type || "Needs a type",
      accounts: 0,
      revenue,
      share: 0,
      blankNames: type ? [] : blankBlock.names,
      blankTotal: type ? 0 : blankBlock.total,
    });
  }
  const retail = merged.filter((row) => row.revenue > 0 && !isDirectDistributorIndustry(row.type));
  const total = retail.reduce((sum, row) => sum + row.revenue, 0);
  for (const row of retail) row.share = total > 0 ? row.revenue / total : 0;
  return retail.sort((a, b) => b.revenue - a.revenue || a.type.localeCompare(b.type));
}

export type IndustryMonthlyRow = { type: string; locations: number; monthly: number | null; tooEarly: number; aov: number };

/**
 * Per industry: locations that ordered in the period and the average of their monthly run rates (src/lib/run-rate.ts).
 * `monthly` is null when every location is under 60 days or had no revenue in the window; those rows sort last.
 */
export function industryMonthlyPerLocation(rows: SqlRow[]): IndustryMonthlyRow[] {
  return rows
    .map((row) => ({
      type: text(row.industry) || "Needs a type",
      locations: num(row.locations),
      monthly: row.monthly == null ? null : num(row.monthly),
      tooEarly: num(row.too_early),
      aov: num(row.aov),
    }))
    .filter((row) => row.locations > 0 && !isDirectDistributorIndustry(row.type))
    .sort((a, b) => (b.monthly ?? -1) - (a.monthly ?? -1) || a.type.localeCompare(b.type));
}

export function accountName(row: SqlRow): AccountName {
  return { id: text(row.id), name: text(row.name) || "Unnamed account" };
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

