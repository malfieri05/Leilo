import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import {
  NO_INDUSTRY_LABEL,
  NO_OWNER,
  gapView,
  kindLabel,
  neverOrderedNotes,
  lostLabel,
  parseGapFilters,
  type GapRow,
} from "@/lib/pod-gaps/model";
import type { FitTable } from "@/lib/product-fit/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const GAP_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "name", header: "Location", kind: "text" },
  { key: "account", header: "Account", kind: "text" },
  { key: "channel", header: "Channel", kind: "text" },
  { key: "partner", header: "DSD partner", kind: "text" },
  { key: "owner", header: "Owner", kind: "text" },
  { key: "industry", header: "Industry type", kind: "text" },
  { key: "state", header: "State", kind: "text" },
  { key: "missingCan", header: "Missing can flavors", kind: "text" },
  { key: "missingPowder", header: "Missing Kava powder flavors", kind: "text" },
  { key: "never", header: "Product opportunities", kind: "text" },
  { key: "lost", header: "Lost PODs (last order)", kind: "text" },
  { key: "lastOrder", header: "Last order", kind: "date" },
  { key: "revenue", header: "Revenue, last 12 months", kind: "money" },
];

export function gapExportRow(row: GapRow, fit: FitTable) {
  return {
    name: row.name,
    account: row.hasParent ? row.accountName : "Stands alone",
    channel: row.channels.join(", "),
    partner: row.partners.map((slug) => dsdPartnerBySlug(slug)?.label ?? slug).join(", "),
    owner: row.owner ?? NO_OWNER,
    industry: row.industry ?? NO_INDUSTRY_LABEL,
    state: row.state,
    missingCan: row.missing.can.join("; "),
    missingPowder: row.missing.powder.join("; "),
    never: neverOrderedNotes(row, fit)
      .filter((note) => row.opportunities.includes(note.kind))
      .map((note) => `${kindLabel(note.kind)} (${note.reason})`)
      .join("; "),
    lost: row.lost.map((pod) => `${lostLabel(pod)} (${pod.last})`).join("; "),
    lastOrder: row.lastOrder,
    revenue: row.revenue12m,
  };
}

/** Every location that matches the filters, not just the rows showing. */
export async function podGapSheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const result = await loadPodGaps(todayIso());
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (result.state === "error") return { ok: false, message: result.message };
  const view = gapView(result.data, parseGapFilters(input));
  return {
    ok: true,
    sheets: [
      { name: "POD gaps", columns: GAP_EXPORT_COLUMNS, rows: view.rows.map((row) => gapExportRow(row, result.data.fit)) },
      {
        name: "Flavor summary",
        columns: [
          { key: "flavor", header: "Flavor", kind: "text" },
          { key: "type", header: "Product type", kind: "text" },
          { key: "carrying", header: "Active locations carrying", kind: "number" },
          { key: "notCarrying", header: "Active locations not carrying", kind: "number" },
          { key: "lostRecently", header: "Lost in the last 90 days", kind: "number" },
        ],
        rows: view.flavors.map((row) => ({ ...row, type: kindLabel(row.kind) })),
      },
    ],
  };
}
