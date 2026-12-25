import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { NO_INDUSTRY_LABEL, NO_OWNER, parseReorderFilters, reorderView, type ReorderRow } from "@/lib/reorder/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const REORDER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "name", header: "Location", kind: "text" },
  { key: "account", header: "Account", kind: "text" },
  { key: "channel", header: "Channel", kind: "text" },
  { key: "partner", header: "DSD partner", kind: "text" },
  { key: "owner", header: "Owner", kind: "text" },
  { key: "industry", header: "Industry type", kind: "text" },
  { key: "state", header: "State", kind: "text" },
  { key: "gap", header: "Typical gap (days)", kind: "number" },
  { key: "since", header: "Days since last order", kind: "number" },
  { key: "times", header: "How overdue (x the gap)", kind: "number" },
  { key: "lastOrder", header: "Last order", kind: "date" },
  { key: "lastAmount", header: "Last order amount", kind: "money" },
  { key: "average", header: "Average order", kind: "money" },
  { key: "atRisk", header: "Revenue at risk (avg monthly revenue)", kind: "money" },
  { key: "tooEarly", header: "Too early (under 60 days)", kind: "text" },
];

export function reorderExportRow(row: ReorderRow) {
  return {
    name: row.name,
    account: row.hasParent ? row.accountName : "Stands alone",
    channel: row.channel,
    partner: row.partner ? (dsdPartnerBySlug(row.partner)?.label ?? row.partner) : null,
    owner: row.owner ?? NO_OWNER,
    industry: row.industry ?? NO_INDUSTRY_LABEL,
    state: row.state,
    gap: row.gapDays,
    since: row.daysSince,
    times: Math.round(row.times * 10) / 10,
    lastOrder: row.lastOrder,
    lastAmount: row.lastAmount,
    average: row.averageOrder,
    atRisk: row.revenueAtRisk,
    tooEarly: row.runRateTooEarly ? "Yes" : null,
  };
}

/** Every overdue location that matches the filters, not just the current page. */
export async function reorderSheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const result = await loadReorderSnapshot(todayIso());
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (result.state === "error") return { ok: false, message: result.message };
  const view = reorderView(result.data, parseReorderFilters(input));
  return {
    ok: true,
    sheets: [{ name: "Overdue to reorder", columns: REORDER_EXPORT_COLUMNS, rows: view.rows.map(reorderExportRow) }],
  };
}
