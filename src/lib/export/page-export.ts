import { listSources } from "@/lib/sources/status";
import { listAccounts, listEnrichedShopifyAccounts } from "@/lib/sources/accounts";
import { chainsWithRevenue, showsZeroChains } from "@/lib/sources/chain-account-industry";
import { loadChainAccounts } from "@/lib/sources/chain-accounts";
import { loadCustomerServiceBoard } from "@/lib/sources/customer-service-overview";
import { loadDirectOverview, loadDirectRest } from "@/lib/sources/direct-overview";
import { loadDsdOverview, loadDsdRest } from "@/lib/sources/dsd-overview";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { loadGroceryFinanceContext } from "@/lib/sources/finance-grocery";
import { loadKeheOverview, loadKeheSalesRest } from "@/lib/sources/kehe-overview";
import { stockDcLabel } from "@/lib/kehe-stock-labels";
import { loadCompetitorDoors, loadLeads } from "@/lib/sources/leads-overview";
import { loadPromos } from "@/lib/sources/promo-overview";
import { parsePromoQuery } from "@/lib/sources/promo-model";
import { loadOverviewLeaders, loadSalesOverview } from "@/lib/sources/sales-overview";
import { parseSalesQuery, todayIso, type ChannelKey } from "@/lib/sources/sales-overview-model";
import { loadSkuCatalog } from "@/lib/sources/sku-overview";
import { filledColumns } from "@/lib/sources/sku-table";
import { loadSpins } from "@/lib/sources/spins-overview";
import { parseSpinsQuery } from "@/lib/sources/spins-model";
import { loadTrackingOverview } from "@/lib/sources/tracking-overview";
import { loadUnfiOverview, loadUnfiRest } from "@/lib/sources/unfi-overview";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { loadLocatorTable } from "@/lib/store-locations";
import { filterByOrderActivity } from "@/lib/door-order-activity";
import { filterRetailerDoors, parseRetailerMapFilters } from "@/lib/retailer-map-filters";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";
import { loadRetailerMap } from "@/lib/retailer-map-load";
import { DIRECTORY_STATUS_LABELS } from "@/lib/directory/types";
import type { ExportCell, ExportColumn, ExportPayload, ExportSheet } from "@/lib/export/types";
import { directorySheets } from "@/lib/export/directory-export";
import { distributorSheets } from "@/lib/export/distributor-export";
import { reorderSheets } from "@/lib/export/reorder-export";
import { podGapSheets } from "@/lib/export/pod-gaps-export";
import { newCustomerSheets } from "@/lib/export/new-customers-export";
import { velocitySheets } from "@/lib/export/velocity-export";
import { repSheets } from "@/lib/export/rep-export";
import { searchRecord, viewExportParts } from "@/lib/export/view-context";
import type { TopAccountRow } from "@/lib/sources/channel-trends";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";

function col(key: string, header: string, kind: ExportColumn["kind"] = "text"): ExportColumn {
  return { key, header, kind };
}

function sheet(name: string, columns: ExportColumn[], rows: Record<string, ExportCell>[]): ExportSheet {
  return { name, columns, rows };
}

function fail(state: string, message?: string): ExportPayload {
  if (state === "no-database") return { ok: false, message: "The database is not connected." };
  return { ok: false, message: message || "This view could not be exported." };
}

function storeId(value: string | undefined) {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return null;
  return value;
}

function trendRows(points: TrendPoint[]) {
  return points.map((point) => ({
    label: point.label,
    value: point.value,
    priorYear: point.priorYearValue ?? null,
  }));
}

function seriesRows(series: TrendSeries[]) {
  return series.flatMap((item) =>
    item.points.map((point) => ({
      series: item.label,
      label: point.label,
      value: point.value,
      priorYear: point.priorYearValue ?? null,
    })),
  );
}

function accountRows(rows: TopAccountRow[]) {
  return rows.map((row) => ({
    name: row.name,
    city: row.city,
    state: row.state,
    revenue: row.revenue,
    canPods: row.canPods,
    mixPods: row.mixPods,
    extractPods: row.extractPods,
    flakesPods: row.flakesPods,
    industryType: row.industryType,
    locationCount: row.locationCount,
    shareOfTotal: row.shareOfTotal ?? null,
    shareOfChannel: row.shareOfChannel ?? null,
    mainChannel: row.mainChannel ?? null,
    runRate: row.runRate?.monthly ?? null,
    runRateTooEarly: row.runRate ? row.runRate.tooEarlyCount : null,
  }));
}

/**
 * The Leaders lists as the channel page shows them: locations ("Accounts", the sheet's old name) and accounts rolled
 * up to the parent, with % of total and % of channel revenue from the page's own loader.
 */
function leaderSheets(locations: TopAccountRow[], rest: { state: string; accountLeaders?: TopAccountRow[] }) {
  return [
    sheet("Accounts", ACCOUNT_COLS, accountRows(locations)),
    sheet("Account leaders", ACCOUNT_COLS, accountRows(rest.state === "ready" ? (rest.accountLeaders ?? []) : [])),
  ];
}

const TREND_COLS = [col("label", "Period"), col("value", "Value", "money"), col("priorYear", "Prior year", "money")];
const SERIES_COLS = [
  col("series", "Series"),
  col("label", "Period"),
  col("value", "Value", "money"),
  col("priorYear", "Prior year", "money"),
];
const ACCOUNT_COLS = [
  col("name", "Account"),
  col("city", "City"),
  col("state", "State"),
  col("revenue", "Revenue", "money"),
  col("canPods", "Can PODs", "number"),
  col("mixPods", "Kava powder PODs", "number"),
  col("extractPods", "Kava extract PODs", "number"),
  col("flakesPods", "Kava flakes PODs", "number"),
  col("industryType", "Industry"),
  col("locationCount", "Locations", "number"),
  col("shareOfTotal", "% of total revenue", "percent"),
  col("shareOfChannel", "% of channel revenue", "percent"),
  col("mainChannel", "Main channel"),
  col("runRate", "Avg monthly revenue / location", "money"),
  col("runRateTooEarly", "Locations too early (under 60 days)", "number"),
];

export async function loadPageExport(pathname: string, search: string): Promise<ExportPayload> {
  const parts = viewExportParts(pathname, search);
  const input = searchRecord(search);
  try {
    const sheets = await sheetsFor(pathname, input);
    if (!sheets.ok) return sheets;
    return { ok: true, page: parts.page, region: parts.region, period: parts.period, sheets: sheets.sheets };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Export failed." };
  }
}

const SALES_PATHS: Record<string, ChannelKey> = {
  "/sales": "all",
  "/sales/direct": "direct",
  "/sales/dsd": "dsd",
  "/sales/kehe": "kehe",
  "/sales/unfi": "unfi",
};

async function sheetsFor(
  pathname: string,
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const channel = SALES_PATHS[pathname];
  if (channel) {
    const [sales, velocity] = await Promise.all([salesSheets(input, channel), velocitySheets(input, channel)]);
    return sales.ok ? { ok: true, sheets: [...sales.sheets, ...velocity] } : sales;
  }
  if (pathname === "/stock-status") return fillSheets(input);
  if (pathname === "/chain-accounts") return chainSheets(input);
  if (pathname === "/spins") return spinsSheets(input);
  if (pathname === "/lead-gen") return leadsSheets(input);
  if (pathname === "/promo-calendar") return promoSheets(input);
  if (pathname === "/finance") return financeSheets(input);
  if (pathname === "/retailer-map") return retailerMapSheets(input);
  if (pathname === "/dsd-map") return dsdMapSheets();
  if (pathname === "/customer-service") return ticketSheets(input);
  if (pathname === "/accounts/enrichment") return accountSheets(input);
  if (pathname === "/accounts") return directorySheets(input);
  if (pathname === "/distributors") return distributorSheets(input);
  if (pathname === "/reorder-radar") return reorderSheets(input);
  if (pathname === "/pod-gaps") return podGapSheets(input);
  if (pathname === "/new-customers") return newCustomerSheets(input);
  if (pathname === "/my-accounts") return repSheets(input);
  if (pathname === "/order-tracking") return trackingSheets();
  if (pathname === "/locator") return locatorSheets();
  if (pathname === "/skus") return skuSheets();
  if (pathname === "/sources") return sourceSheets();
  return {
    ok: true,
    sheets: [sheet("View", [col("note", "Note")], [{ note: "This page has no tabular rows behind the current view." }])],
  };
}

async function salesSheets(input: Record<string, string>, channel: "all" | "direct" | "dsd" | "kehe" | "unfi") {
  const parsed = parseSalesQuery({ ...input, channel });
  const today = parsed.today;
  if (channel === "all") {
    const [report, leaders] = await Promise.all([
      loadSalesOverview(parsed.query, parsed.period, today),
      loadOverviewLeaders(parsed.query.region, parsed.period, today),
    ]);
    if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
    return {
      ok: true as const,
      sheets: [
        sheet(
          "Methods",
          [col("label", "Method"), col("revenue", "Revenue", "money"), col("orders", "Orders", "number"), col("priorRevenue", "Prior revenue", "money"), col("share", "Share", "percent")],
          report.methods.map((row) => ({
            label: row.label,
            revenue: row.revenue,
            orders: row.orders,
            priorRevenue: row.priorRevenue,
            share: row.share,
          })),
        ),
        sheet("SKUs", [col("sku", "SKU"), col("revenue", "Revenue", "money")], report.skus.map((row) => ({ sku: row.sku, revenue: row.revenue }))),
        sheet(
          "Industry",
          [col("type", "Industry"), col("accounts", "Accounts", "number"), col("revenue", "Revenue", "money"), col("share", "Share", "percent")],
          report.industry.map((row) => ({ type: row.type, accounts: row.accounts, revenue: row.revenue, share: row.share })),
        ),
        sheet("Channels", SERIES_COLS, seriesRows(report.trends.channels)),
        sheet("Top locations", ACCOUNT_COLS, accountRows(leaders.locations)),
        sheet("Top accounts", ACCOUNT_COLS, accountRows(leaders.accounts)),
      ],
    };
  }
  if (channel === "direct") {
    const [report, rest] = await Promise.all([
      loadDirectOverview(parsed.query.region, parsed.period, today),
      loadDirectRest(parsed.query.region, parsed.period, today),
    ]);
    if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
    return {
      ok: true as const,
      sheets: [
        sheet("Revenue", TREND_COLS, trendRows(report.revenueTrend)),
        sheet(
          "SKUs",
          [col("sku", "SKU"), col("productName", "Product"), col("revenue", "Revenue", "money"), col("pods", "PODs", "number")],
          report.skus.map((row) => ({ sku: row.sku, productName: row.productName, revenue: row.revenue, pods: row.pods })),
        ),
        ...leaderSheets(rest.state === "ready" ? rest.topAccounts : report.topAccounts, rest),
        sheet(
          "Industry",
          [col("type", "Industry"), col("accounts", "Accounts", "number"), col("revenue", "Revenue", "money"), col("share", "Share", "percent")],
          report.industry.map((row) => ({ type: row.type, accounts: row.accounts, revenue: row.revenue, share: row.share })),
        ),
      ],
    };
  }
  if (channel === "dsd") {
    const partner = parsed.query.partner ? normalizePartnerName(parsed.query.partner) || null : null;
    const [report, rest] = await Promise.all([
      loadDsdOverview(parsed.query.region, parsed.period, partner),
      loadDsdRest(parsed.query.region, parsed.period, partner),
    ]);
    if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
    return {
      ok: true as const,
      sheets: [
        sheet("Revenue", TREND_COLS, trendRows(report.revenueTrend)),
        sheet("Sales to partners", SERIES_COLS, seriesRows(report.salesToByPartner)),
        sheet(
          "SKUs",
          [col("sku", "SKU"), col("revenue", "Revenue", "money"), col("pods", "PODs", "number")],
          report.skus.map((row) => ({ sku: row.sku, revenue: row.revenue, pods: row.pods })),
        ),
        ...leaderSheets(rest.state === "ready" ? rest.topRetailers : report.topRetailers, rest),
      ],
    };
  }
  if (channel === "kehe") {
    const [report, rest] = await Promise.all([
      loadKeheOverview(parsed.query.region, parsed.period, today, storeId(input.store)),
      loadKeheSalesRest(parsed.query.region, parsed.period, today),
    ]);
    if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
    return {
      ok: true as const,
      sheets: [
        sheet("Revenue", TREND_COLS, trendRows(report.revenueTrend)),
        sheet("Sales to DC", SERIES_COLS, seriesRows(report.salesToByDc)),
        sheet(
          "SKUs",
          [col("sku", "SKU"), col("productName", "Product"), col("revenue", "Revenue", "money"), col("pods", "PODs", "number")],
          report.skus.map((row) => ({ sku: row.sku, productName: row.productName, revenue: row.revenue, pods: row.pods })),
        ),
        ...leaderSheets(rest.state === "ready" ? rest.topRetailers : report.topRetailers, rest),
      ],
    };
  }
  const [report, rest] = await Promise.all([
    loadUnfiOverview(parsed.query.region, parsed.period, today),
    loadUnfiRest(parsed.query.region, parsed.period),
  ]);
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet("Revenue", TREND_COLS, trendRows(report.revenueTrend)),
      sheet("Sales to DC", SERIES_COLS, seriesRows(report.salesToByDc)),
      sheet(
        "SKUs",
        [col("sku", "SKU"), col("title", "Product"), col("revenue", "Revenue", "money"), col("pods", "PODs", "number")],
        report.skus.map((row) => ({ sku: row.sku, title: row.title, revenue: row.revenue, pods: row.pods })),
      ),
      ...leaderSheets(rest.state === "ready" ? rest.topRetailers : report.topRetailers, rest),
    ],
  };
}

async function fillSheets(input: Record<string, string>) {
  const parsed = parseSalesQuery({ ...input, channel: "kehe" });
  const report = await loadKeheOverview(parsed.query.region, parsed.period, parsed.today, storeId(input.store));
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Fill weeks",
        [col("week", "Week", "date"), col("ordered", "Ordered", "money"), col("shipped", "Shipped", "money"), col("fill", "Fill rate", "percent")],
        report.fill.weeks.map((row) => ({ week: row.week, ordered: row.ordered, shipped: row.shipped, fill: row.fill })),
      ),
      sheet(
        "Lowest fill",
        [col("name", "Store"), col("ordered", "Ordered", "money"), col("shipped", "Shipped", "money"), col("fill", "Fill rate", "percent"), col("zeroWeeks", "Zero weeks", "number")],
        report.fill.lowest.map((row) => ({
          name: row.name,
          ordered: row.ordered,
          shipped: row.shipped,
          fill: row.fill,
          zeroWeeks: row.zeroWeeks,
        })),
      ),
      sheet(
        "DC stock",
        [
          col("dc", "DC"),
          col("upc", "UPC"),
          col("description", "SKU"),
          col("flag", "Status"),
          col("qtyOnHand", "On hand", "number"),
          col("qtyOnPo", "On PO", "number"),
          col("weeksOnHand", "Weeks on hand", "number"),
          col("combinedWeeks", "Combined weeks", "number"),
        ],
        report.stock.map((row) => ({
          dc: stockDcLabel(row.dcCode, row.dcName),
          upc: row.upc,
          description: row.description,
          flag: row.dataError ? "KEHE data error" : row.flag,
          qtyOnHand: row.qtyOnHand,
          qtyOnPo: row.qtyOnPo,
          // KEHE data error rows: KEHE copied the quantity into its weeks, so neither weeks column is usable.
          weeksOnHand: row.dataError ? null : row.weeksOnHand,
          combinedWeeks: row.dataError ? null : row.combinedWeeks,
        })),
      ),
    ],
  };
}

async function chainSheets(input: Record<string, string>) {
  const today = new Date().toISOString().slice(0, 10);
  const report = await loadChainAccounts(today);
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  const industry = input.industry?.trim();
  const listed = chainsWithRevenue(report.chains, showsZeroChains(input.zero));
  const chains = industry && industry !== "all" ? listed.filter((chain) => chain.industryType === industry) : listed;
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Chain accounts",
        [
          col("name", "Account"),
          col("industryType", "Industry"),
          col("customerType", "Customer type"),
          col("locationCount", "Locations", "number"),
          col("revenueAllTime", "Revenue all time", "money"),
          col("revenueYtd", "Revenue YTD", "money"),
          col("revenuePrior90d", "Prior 90 days", "money"),
          col("avgMonthlyRevPerLocation", "Avg monthly revenue (average of locations)", "money"),
          col("tooEarlyLocations", "Locations too early (under 60 days)", "number"),
          col("fillRatePrior30d", "Fill rate 30 days", "percent"),
          col("yoyRevenuePct", "YoY", "percent"),
          col("firstOrderDate", "First order", "date"),
        ],
        chains.map((chain) => ({
          name: chain.name,
          industryType: chain.industryType,
          customerType: chain.customerType,
          locationCount: chain.locationCount,
          revenueAllTime: chain.revenueAllTime,
          revenueYtd: chain.revenueYtd,
          revenuePrior90d: chain.revenuePrior90d,
          avgMonthlyRevPerLocation: chain.avgMonthlyRevPerLocation,
          tooEarlyLocations: chain.runRate?.tooEarlyCount ?? 0,
          fillRatePrior30d: chain.fillRatePrior30d,
          yoyRevenuePct: chain.yoyRevenuePct,
          firstOrderDate: chain.firstOrderDate,
        })),
      ),
    ],
  };
}

async function spinsSheets(input: Record<string, string>) {
  const report = await loadSpins(parseSpinsQuery(input));
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "SPINS rows",
        [
          col("brand", "Brand"),
          col("itemLabel", "Item"),
          col("upc", "UPC"),
          col("retailer", "Retailer"),
          col("geography", "Geography"),
          col("dollars", "Dollars", "money"),
          col("units", "Units", "number"),
          col("rank", "Rank", "number"),
        ],
        report.rows.map((row) => ({
          brand: row.brand,
          itemLabel: row.itemLabel,
          upc: row.upc,
          retailer: row.retailer,
          geography: row.geography,
          dollars: row.dollars,
          units: row.units,
          rank: row.rank,
        })),
      ),
      sheet(
        "Comparison",
        [col("brand", "Brand"), col("dollars", "Dollars", "money"), col("dollarsChange", "Dollar change", "money"), col("units", "Units", "number")],
        report.comparison.map((row) => ({
          brand: row.brand,
          dollars: row.dollars,
          dollarsChange: row.dollarsChange,
          units: row.units,
        })),
      ),
    ],
  };
}

async function leadsSheets(input: Record<string, string>) {
  const parsed = parseSalesQuery(input);
  const report = await loadLeads(parsed.query.region, parsed.period);
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  const doors = await loadCompetitorDoors({
    competitor: input.competitor ?? "",
    state: input.leadState ?? "",
    industry: input.leadIndustry ?? "",
  });
  const leadCols = [
    col("channel", "Channel"),
    col("cohort", "List"),
    col("name", "Account"),
    col("revenue", "Revenue", "money"),
    col("lastShip", "Last ship", "date"),
    col("industry", "Industry"),
  ];
  const leadRows = (["KEHE", "Direct", "DSD"] as const).flatMap((channel) => [
    ...report.atRisk[channel].rows.map((row) => ({
      channel,
      cohort: "At risk",
      name: row.name,
      revenue: row.revenue,
      lastShip: row.lastShip,
      industry: row.industry,
    })),
    ...report.past[channel].rows.map((row) => ({
      channel,
      cohort: "Past",
      name: row.name,
      revenue: row.revenue,
      lastShip: row.lastShip,
      industry: row.industry,
    })),
  ]);
  return {
    ok: true as const,
    sheets: [
      sheet("Leads", leadCols, leadRows),
      sheet(
        "Competitor doors",
        [col("name", "Door"), col("competitor", "Competitor"), col("city", "City"), col("region", "State"), col("industryType", "Industry")],
        doors.map((door) => ({
          name: door.name,
          competitor: door.competitor,
          city: door.city,
          region: door.region,
          industryType: door.industryType,
        })),
      ),
    ],
  };
}

async function promoSheets(input: Record<string, string>) {
  const report = await loadPromos(parsePromoQuery(input));
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Promotions",
        [
          col("account", "Account"),
          col("channel", "Channel"),
          col("distributor", "Distributor"),
          col("startDate", "Start", "date"),
          col("endDate", "End", "date"),
          col("status", "Status"),
          col("summary", "Summary"),
        ],
        report.agenda.map((row) => ({
          account: row.account,
          channel: row.channel,
          distributor: row.distributor,
          startDate: row.startDate,
          endDate: row.endDate,
          status: row.status,
          summary: row.summary,
        })),
      ),
    ],
  };
}

async function financeSheets(input: Record<string, string>) {
  const parsed = parseSalesQuery(input);
  const report = await loadGroceryFinanceContext(parsed.query.region, parsed.period);
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Grocery retailers",
        [
          col("name", "Retailer"),
          col("industry", "Industry"),
          col("region", "Region"),
          col("revenueInPeriod", "Period revenue", "money"),
          col("revenueLifetime", "Lifetime revenue", "money"),
          col("lastShip", "Last ship", "date"),
          col("locationCount", "Locations", "number"),
          col("accountStatus", "Status"),
        ],
        report.retailers.map((row) => ({
          name: row.name,
          industry: row.industry,
          region: row.region,
          revenueInPeriod: row.revenueInPeriod,
          revenueLifetime: row.revenueLifetime,
          lastShip: row.lastShip,
          locationCount: row.locationCount,
          accountStatus: row.accountStatus,
        })),
      ),
    ],
  };
}

async function dsdMapSheets() {
  const report = await loadDsdTerritoryMap();
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "DSD territories",
        [col("name", "Partner"), col("region", "State"), col("industryType", "Industry"), col("territory", "Territory"), col("states", "States")],
        report.partners.map((partner) => ({
          name: partner.name,
          region: partner.region,
          industryType: partner.industryType,
          territory: partner.territory,
          states: partner.states.join(", "),
        })),
      ),
    ],
  };
}

/** The locations the map's filters select, with or without a pin. The search box is not in the URL, so it is not applied. */
async function retailerMapSheets(input: Record<string, string>) {
  const report = await loadRetailerMap(todayIso());
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  const filters = parseRetailerMapFilters(input);
  const doors = filterByOrderActivity(
    filterRetailerDoors(report.doors, filters),
    filters.ordered,
    new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
    storeLocatorActiveDays(),
  );
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Locations",
        [
          col("name", "Location"),
          col("address", "Address"),
          col("city", "City"),
          col("region", "State"),
          col("customerType", "Customer type"),
          col("industryType", "Industry type"),
          col("lastShip", "Last order", "date"),
          col("revenue", "Revenue, last 12 months", "money"),
          col("runRate", "Avg monthly revenue", "money"),
          col("tooEarly", "Too early (under 60 days)"),
          col("pinned", "On the map"),
          col("selfDistribution", "Self-distribution"),
        ],
        doors.map((row) => ({
          name: row.name,
          address: row.address,
          city: row.city,
          region: row.region,
          customerType: row.customerType ? DIRECTORY_STATUS_LABELS[row.customerType] : null,
          industryType: row.industryType ?? "Needs a type",
          lastShip: row.lastShip ?? null,
          revenue: row.commerce?.revenue ?? 0,
          runRate: row.runRate?.monthly ?? null,
          tooEarly: row.runRate?.tooEarly ? "Yes" : "No",
          pinned: Number.isFinite(row.lat) && Number.isFinite(row.lng) ? "Yes" : "No",
          selfDistribution: row.selfDistribution ? "Yes" : "No",
        })),
      ),
    ],
  };
}

async function ticketSheets(input: Record<string, string>) {
  const pipeline = input.pipeline === "dtc" ? "dtc" : "b2b";
  const board = await loadCustomerServiceBoard(pipeline);
  if (board.state !== "ready") {
    return fail(board.state, board.state === "error" || board.state === "empty" ? board.message : undefined);
  }
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Tickets",
        [
          col("subject", "Subject"),
          col("stageLabel", "Status"),
          col("ownerName", "Owner"),
          col("priority", "Priority"),
          col("createdAt", "Created", "date"),
          col("closedAt", "Closed", "date"),
          col("description", "Description"),
        ],
        board.tickets.map((ticket) => ({
          subject: ticket.subject,
          stageLabel: ticket.stageLabel,
          ownerName: ticket.ownerName,
          priority: ticket.priority,
          createdAt: ticket.createdAt,
          closedAt: ticket.closedAt,
          description: ticket.description,
        })),
      ),
    ],
  };
}

async function accountSheets(input: Record<string, string>) {
  if (input.view === "raw") {
    const list = await listAccounts({ limit: 100 });
    if (list.state !== "ready") return fail(list.state, list.state === "error" ? list.message : undefined);
    return {
      ok: true as const,
      sheets: [
        sheet(
          "Accounts",
          [col("name", "Account"), col("industryType", "Industry"), col("customerType", "Customer type"), col("orderingMethod", "Method"), col("region", "Region"), col("source", "Source")],
          list.rows.map((row) => ({
            name: row.name,
            industryType: row.industryType,
            customerType: row.customerType,
            orderingMethod: row.orderingMethod,
            region: row.region,
            source: row.source,
          })),
        ),
      ],
    };
  }
  const list = await listEnrichedShopifyAccounts({
    limit: 100,
    needsType: input.filter === "needs-type",
    needsHubSpotMatch: input.filter === "no-match",
  });
  if (list.state !== "ready") return fail(list.state, list.state === "error" ? list.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Accounts",
        [
          col("name", "Account"),
          col("industryType", "Industry"),
          col("customerType", "Customer type"),
          col("hubspotOrderingMethod", "HubSpot method"),
          col("region", "Region"),
          col("accountStatus", "Status"),
        ],
        list.rows.map((row) => ({
          name: row.name,
          industryType: row.industryType,
          customerType: row.customerType,
          hubspotOrderingMethod: row.hubspotOrderingMethod,
          region: row.region,
          accountStatus: row.accountStatus,
        })),
      ),
    ],
  };
}

async function trackingSheets() {
  const report = await loadTrackingOverview();
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "POS",
        [col("reference", "Reference"), col("destination", "Destination"), col("carrier", "Carrier"), col("status", "Status"), col("trackingNumber", "Tracking")],
        report.pos.rows.map((row) => ({
          reference: row.reference,
          destination: row.destination,
          carrier: row.carrier,
          status: row.status,
          trackingNumber: row.trackingNumber,
        })),
      ),
      sheet(
        "Samples",
        [col("reference", "Reference"), col("account", "Account"), col("company", "Company"), col("shipDate", "Ship date", "date"), col("shipmentStatus", "Status")],
        report.sampleOrders.rows.map((row) => ({
          reference: row.reference,
          account: row.account,
          company: row.company,
          shipDate: row.shipDate,
          shipmentStatus: row.shipmentStatus,
        })),
      ),
      sheet(
        "LTL",
        [col("reference", "Reference"), col("shipDate", "Ship date", "date"), col("landDate", "Land date", "date"), col("carrier", "Carrier"), col("status", "Status"), col("proNumber", "PRO")],
        report.ltl.rows.map((row) => ({
          reference: row.reference,
          shipDate: row.shipDate,
          landDate: row.landDate,
          carrier: row.carrier,
          status: row.status,
          proNumber: row.proNumber,
        })),
      ),
    ],
  };
}

async function locatorSheets() {
  const report = await loadLocatorTable();
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Store list",
        [col("name", "Door"), col("address", "Address"), col("city", "City"), col("region", "State"), col("channel", "Channel")],
        report.rows.map((row) => ({
          name: row.name,
          address: row.address,
          city: row.city,
          region: row.region,
          channel: row.channel ?? null,
        })),
      ),
    ],
  };
}

async function skuSheets() {
  const report = await loadSkuCatalog();
  if (report.state !== "ready") return fail(report.state, report.state === "error" ? report.message : undefined);
  const columns = filledColumns(report.rows);
  return {
    ok: true as const,
    sheets: [
      sheet(
        "SKUs",
        columns.map((column) => col(column.key, column.label, column.kind)),
        report.rows.map((row) => Object.fromEntries(columns.map((column) => [column.key, column.value(row)]))),
      ),
    ],
  };
}

async function sourceSheets() {
  const report = await listSources();
  if (report.error) return { ok: false as const, message: report.error };
  return {
    ok: true as const,
    sheets: [
      sheet(
        "Sources",
        [col("name", "Source"), col("method", "Method"), col("status", "Status"), col("lastSuccess", "Last success"), col("detail", "Detail")],
        report.rows.map((row) => ({
          name: row.name,
          method: row.method,
          status: row.status,
          lastSuccess: row.lastSuccess,
          detail: row.detail,
        })),
      ),
    ],
  };
}
