import { cookies } from "next/headers";
import { getDistributors } from "@/lib/directory";
import { applyDirectoryPrefs, columnsFor, prefsCookieName } from "@/lib/directory/columns";
import { throughChangePct } from "@/lib/directory/distributor-list";
import { parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";
import { NO_THROUGH_DATA } from "@/lib/directory/tooltips";
import { DISTRIBUTOR_KIND_LABELS, DISTRIBUTOR_STATUS_LABELS, type DistributorRow } from "@/lib/directory/types";
import type { ExportCell, ExportColumn, ExportKind, ExportSheet } from "@/lib/export/types";
import { velocityOf } from "@/lib/pods/velocity-model";
import { distributorFilterBits } from "@/lib/export/view-context";

const KINDS: Record<string, ExportKind> = {
  accounts: "number",
  locations: "number",
  salesTo: "money",
  salesThrough: "money",
  change: "percent",
  skus: "number",
  mixPods: "number",
  extractPods: "number",
  flakesPods: "number",
  canVelocity: "number",
  powderVelocity: "number",
  fillRate: "percent",
  firstOrder: "date",
  lastOrder: "date",
};

const round2 = (value: number | null) => (value == null ? null : Math.round(value * 100) / 100);

/** Columns and rows for the distributors showing in the table. Cells without data stay blank, never zero. */
export function distributorSheet(rows: DistributorRow[], visible: string[]): ExportSheet {
  const columns: ExportColumn[] = columnsFor("distributors")
    .filter((column) => visible.includes(column.id))
    .map((column) => ({
      key: column.id,
      header:
        column.id === "hubspot"
          ? "HubSpot link"
          : column.id === "canVelocity" || column.id === "powderVelocity"
            ? `${column.label} ($ per POD per week)`
            : column.label,
      kind: KINDS[column.id] ?? "text",
    }));
  return {
    name: "Distributors",
    columns,
    rows: rows.map((row): Record<string, ExportCell> => {
      const change = throughChangePct(row);
      return {
        name: row.name,
        kind: DISTRIBUTOR_KIND_LABELS[row.kind],
        territory: row.territory,
        status: DISTRIBUTOR_STATUS_LABELS[row.status],
        accounts: row.hasThroughData ? row.accountsServed : null,
        locations: row.hasThroughData ? row.locationsServed : null,
        salesTo: row.salesTo,
        salesThrough: row.hasThroughData ? row.salesThrough : null,
        change: change == null ? null : change / 100,
        skus: row.skusCarried,
        mixPods: row.mixPods,
        extractPods: row.extractPods,
        flakesPods: row.flakesPods,
        canVelocity: round2(row.velocity ? velocityOf(row.velocity.can, "dollars") : null),
        powderVelocity: round2(row.velocity ? velocityOf(row.velocity.powder, "dollars") : null),
        fillRate: row.fillRatePct == null ? null : row.fillRatePct / 100,
        firstOrder: row.firstOrderDate,
        lastOrder: row.lastOrder,
        hubspot: row.hubspotUrl,
      };
    }),
  };
}

/** Every distributor that matches the filters, not just the current page, with the columns the user has showing. */
export async function distributorSheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const store = await cookies();
  const prefs = applyDirectoryPrefs(input, "distributors", store.get(prefsCookieName("distributors"))?.value);
  const { scope } = parseDirectoryScope(prefs.input, new Date());
  const filters = { ...parseDistributorFilters(prefs.input), page: 1, pageSize: 1_000_000 };

  const result = await getDistributors({ scope, filters });
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (result.state !== "ready") {
    return { ok: false, message: result.state === "error" ? result.message : "This view could not be exported." };
  }
  const { rows } = result.data;
  return {
    ok: true,
    sheets: [
      distributorSheet(rows, prefs.columns),
      {
        name: "Filters",
        columns: [
          { key: "filter", header: "Filter", kind: "text" },
          { key: "value", header: "Value", kind: "text" },
        ],
        rows: [
          { filter: "Region", value: scope.region },
          { filter: "Period", value: scope.periodLabel },
          ...distributorFilterBits(prefs.input).map((bit) => ({ filter: bit.label, value: bit.value })),
          { filter: "Rows", value: String(rows.length) },
          { filter: "Blank sales through or served counts", value: NO_THROUGH_DATA },
        ],
      },
    ],
  };
}
