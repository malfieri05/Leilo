import { FIT_ACTIVE_DAYS, FIT_RULE_LABELS } from "@/config/product-fit";
import { gapRow, isActiveStatus, NO_INDUSTRY_LABEL, type GapSnapshot } from "@/lib/pod-gaps/model";
import { POD_KIND_LABELS, POD_KINDS, type PodKind } from "@/lib/pods/events";
import { formatShare, industryKey, notShownReason, type FitCell, type FitSettings } from "@/lib/product-fit/model";
import { addDays } from "@/lib/sources/sales-overview-model";
import type { ExportSheet } from "@/lib/export/types";

/** One cell of the Admin > Product Fit grid: the fit, plus how many POD Gaps locations it flags. */
export type GridCell = FitCell & {
  /** Locations POD Gaps lists (not Past customers) of this Industry Type that never ordered the type, when it fits. */
  flagging: number;
  /** For Auto cells that are not a fit: "below 15%" or "fewer than 10 active stores". */
  why: string | null;
};

export type GridRow = {
  /** The HubSpot value; "" for blank. */
  industry: string;
  label: string;
  cells: Record<PodKind, GridCell>;
  /** The Industry Type's own active locations (a paid order in the last 90 days). */
  active: number;
  /** Locations POD Gaps lists (not Past customers), and those with at least one product opportunity. */
  listed: number;
  withOpportunity: number;
};

export type ProductFitGrid = {
  asOf: string;
  settings: FitSettings;
  rows: GridRow[];
  columns: Record<PodKind, { flagging: number; buyers: number; active: number }>;
  totals: { active: number; listed: number; withOpportunity: number };
};

/** The grid for a POD gaps snapshot whose fit table was built with the rules to show. */
export function productFitGrid(snapshot: GapSnapshot): ProductFitGrid {
  const { fit } = snapshot;
  const activeFrom = addDays(snapshot.asOf, -FIT_ACTIVE_DAYS);
  type Tally = { active: number; listed: number; withOpportunity: number; flagging: Record<PodKind, number> };
  const tallies = new Map<string, Tally>(
    fit.rows.map((row) => [row.industry, { active: 0, listed: 0, withOpportunity: 0, flagging: { can: 0, powder: 0, extract: 0, flakes: 0 } }]),
  );
  for (const location of snapshot.locations) {
    const tally = tallies.get(industryKey(location.industry));
    if (!tally) continue;
    if (location.lastOrder && location.lastOrder > activeFrom && location.lastOrder <= snapshot.asOf) tally.active += 1;
    if (!isActiveStatus(location.status)) continue;
    tally.listed += 1;
    const { opportunities } = gapRow(location, snapshot);
    if (opportunities.length) tally.withOpportunity += 1;
    for (const kind of opportunities) tally.flagging[kind] += 1;
  }
  const rows = fit.rows.map((row): GridRow => {
    const tally = tallies.get(row.industry)!;
    const cells = Object.fromEntries(
      POD_KINDS.map((kind) => {
        const cell = row.cells[kind];
        const why = cell.rule === "auto" && !cell.fit ? autoWhy(cell, fit.settings) : null;
        return [kind, { ...cell, flagging: tally.flagging[kind], why }];
      }),
    ) as Record<PodKind, GridCell>;
    return { industry: row.industry, label: row.industry || NO_INDUSTRY_LABEL, cells, active: tally.active, listed: tally.listed, withOpportunity: tally.withOpportunity };
  });
  const sum = (pick: (row: GridRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const blank = fit.rows.find((row) => !row.industry)!;
  const columns = Object.fromEntries(
    POD_KINDS.map((kind) => [
      kind,
      { flagging: sum((row) => row.cells[kind].flagging), buyers: blank.cells[kind].buyers, active: blank.cells[kind].active },
    ]),
  ) as ProductFitGrid["columns"];
  return {
    asOf: snapshot.asOf,
    settings: fit.settings,
    rows,
    columns,
    totals: { active: sum((row) => row.active), listed: sum((row) => row.listed), withOpportunity: sum((row) => row.withOpportunity) },
  };
}

function autoWhy(cell: FitCell, settings: FitSettings) {
  if (cell.reason === "few") return `fewer than ${settings.minActive} active stores`;
  return `below ${formatShare(settings.minAdoption)}`;
}

/** One CSV row per Industry Type × product type, with the adoption numbers. */
export function productFitSheet(grid: ProductFitGrid): ExportSheet {
  return {
    name: "Product Fit",
    columns: [
      { key: "industry", header: "Industry Type", kind: "text" },
      { key: "product", header: "Product type", kind: "text" },
      { key: "rule", header: "Rule", kind: "text" },
      { key: "adoption", header: "Peer adoption", kind: "percent" },
      { key: "buyers", header: "Active stores that bought it (12 months)", kind: "number" },
      { key: "active", header: "Active stores compared (90 days)", kind: "number" },
      { key: "fit", header: "Fit", kind: "text" },
      { key: "flagging", header: "Locations flagged", kind: "number" },
      { key: "why", header: "Why not a fit", kind: "text" },
    ],
    rows: grid.rows.flatMap((row) =>
      POD_KINDS.map((kind) => {
        const cell = row.cells[kind];
        return {
          industry: row.label,
          product: POD_KIND_LABELS[kind],
          rule: FIT_RULE_LABELS[cell.rule],
          adoption: cell.adoption,
          buyers: cell.buyers,
          active: cell.active,
          fit: cell.fit ? "Yes" : "No",
          flagging: cell.flagging,
          why: cell.fit ? null : notShownReason(cell, row.industry, grid.settings),
        };
      }),
    ),
  };
}
