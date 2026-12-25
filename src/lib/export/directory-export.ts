import { cookies } from "next/headers";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import { getAccounts, getLocations } from "@/lib/directory";
import { NO_INDUSTRY, applyDirectoryPrefs, prefsCookieName, revenueLabel } from "@/lib/directory/columns";
import { parseDirectoryFilters, parseDirectoryLevel, parseDirectoryScope } from "@/lib/directory/params";
import {
  DIRECTORY_STATUS_LABELS,
  type AccountRow,
  type BuysThrough,
  type DirectoryLevel,
  type ListPage,
  type LocationRow,
} from "@/lib/directory/types";
import type { ExportCell, ExportColumn, ExportSheet } from "@/lib/export/types";
import { directoryFilterBits } from "@/lib/export/view-context";

function col(key: string, header: string, kind: ExportColumn["kind"] = "text"): ExportColumn {
  return { key, header, kind };
}

function throughText(value: BuysThrough) {
  return value.channels
    .map((channel) =>
      channel === "DSD" && value.dsdPartners.length
        ? `DSD (${value.dsdPartners.map((slug) => dsdPartnerBySlug(slug)?.label ?? slug).join(", ")})`
        : channel,
    )
    .join(", ");
}

/**
 * Rows behind /accounts: every row that matches the filters at the selected level, not just the current page,
 * with the columns the user has showing. Sort follows the URL, then the remembered choice.
 */
export async function directorySheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const level: DirectoryLevel = parseDirectoryLevel(input);
  const store = await cookies();
  const prefs = applyDirectoryPrefs(input, level, store.get(prefsCookieName(level))?.value);
  const { scope } = parseDirectoryScope(prefs.input, new Date());
  const parsed = parseDirectoryFilters(prefs.input, level);
  const filters = { ...parsed, page: 1, pageSize: 1_000_000 };

  const result = level === "accounts" ? await getAccounts({ scope, filters }) : await getLocations({ scope, filters });
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (result.state !== "ready") {
    return { ok: false, message: result.state === "error" ? result.message : "This view could not be exported." };
  }
  const page = result.data as ListPage<AccountRow | LocationRow>;
  const has = (id: string) => prefs.columns.includes(id);

  const columns: ExportColumn[] = [];
  const add = (id: string, items: ExportColumn[]) => {
    if (has(id)) columns.push(...items);
  };

  if (level === "accounts") {
    columns.push(col("name", "Account"));
    add("industry", [col("industry", "Industry type")]);
    add("status", [col("status", "Status (best among locations)")]);
    add("through", [col("through", "Buys through")]);
    add("locations", [col("ordering", "Locations ordering", "number"), col("total", "Total locations", "number")]);
    add("penetration", [col("penetration", "Penetration %", "percent")]);
    add("lastOrder", [col("lastOrder", "Last order", "date")]);
    add("revenue", [col("revenue", revenueLabel(scope), "money")]);
    add("runRate", [col("runRate", "Avg monthly revenue", "money"), col("runRateAnnual", "Annual (× 12)", "money"), col("tooEarly", "Too early")]);
    add("change", [col("change", "vs last year", "percent")]);
    add("skus", [
      col("skus", "Can PODs", "number"),
      col("cansUnreported", "Can flavors not reported"),
      col("formats", "Formats"),
      col("otherProducts", "Other products"),
    ]);
    add("mixPods", [col("mixPods", "Kava powder PODs", "number")]);
    add("extractPods", [col("extractPods", "Kava extract PODs", "number")]);
    add("flakesPods", [col("flakesPods", "Kava flakes PODs", "number")]);
    add("hubspot", [col("hubspot", "HubSpot link")]);
  } else {
    columns.push(col("name", "Location"));
    add("account", [col("account", "Parent account")]);
    add("industry", [col("industry", "Industry type")]);
    add("status", [col("status", "Status")]);
    add("through", [col("through", "Buys through")]);
    add("state", [col("state", "State")]);
    add("lastOrder", [col("lastOrder", "Last order", "date")]);
    add("revenue", [col("revenue", revenueLabel(scope), "money")]);
    add("runRate", [col("runRate", "Avg monthly revenue", "money"), col("runRateAnnual", "Annual (× 12)", "money"), col("tooEarly", "Too early")]);
    add("change", [col("change", "vs last year", "percent")]);
    add("skus", [
      col("skus", "Can PODs", "number"),
      col("cansUnreported", "Can flavors not reported"),
      col("formats", "Formats"),
      col("otherProducts", "Other products"),
    ]);
    add("mixPods", [col("mixPods", "Kava powder PODs", "number")]);
    add("extractPods", [col("extractPods", "Kava extract PODs", "number")]);
    add("flakesPods", [col("flakesPods", "Kava flakes PODs", "number")]);
    add("hubspot", [col("hubspot", "HubSpot link")]);
  }

  const rows = page.rows.map((row) => {
    const out: Record<string, ExportCell> = {
      name: row.name,
      industry: row.industryType ?? NO_INDUSTRY,
      status: row.status ? DIRECTORY_STATUS_LABELS[row.status] : null,
      through: throughText(row.buysThrough),
      lastOrder: row.lastOrder,
      revenue: row.periodRevenue,
      change: row.changePct == null ? null : row.changePct / 100,
      runRate: row.runRate?.monthly ?? null,
      runRateAnnual: row.runRate?.annual ?? null,
      tooEarly: row.runRate?.tooEarly ? "Yes" : null,
      skus: row.skusCarried,
      cansUnreported: row.skusCarried === 0 && row.cansUnreported ? "Yes" : null,
      mixPods: row.mixPods,
      extractPods: row.extractPods,
      flakesPods: row.flakesPods,
      formats: row.skuFormats.join(", "),
      otherProducts: row.otherProducts.join(", "),
      hubspot: row.hubspotUrl,
    };
    if ("orderingLocations" in row) {
      out.ordering = row.orderingLocations;
      out.total = row.totalLocations;
      out.penetration = row.penetrationPct == null ? null : row.penetrationPct / 100;
    } else {
      out.account = row.hasParentAccount ? row.accountName : "Stands alone";
      out.state = row.state;
    }
    return out;
  });

  const levelName = level === "accounts" ? "Accounts" : "Locations";
  const summary = directoryFilterBits(prefs.input, level);
  return {
    ok: true,
    sheets: [
      { name: levelName, columns, rows },
      {
        name: "Filters",
        columns: [col("filter", "Filter"), col("value", "Value")],
        rows: [
          { filter: "Level", value: `${levelName} (one row per ${level === "accounts" ? "account" : "location"})` },
          { filter: "Region", value: scope.region },
          { filter: "Period", value: scope.periodLabel },
          ...(summary.length
            ? summary.map((bit) => ({ filter: bit.label, value: bit.value }))
            : [{ filter: "Other filters", value: "None" }]),
          { filter: "Rows", value: String(rows.length) },
        ],
      },
    ],
  };
}
