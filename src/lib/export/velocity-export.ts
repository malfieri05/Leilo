import type { ExportSheet } from "@/lib/export/types";
import { POD_KINDS, POD_KIND_LABELS } from "@/lib/pods/events";
import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { averagePods, kindCell, velocityFlavors, velocityOf, type VelocityCell } from "@/lib/pods/velocity-model";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { parseSalesQuery, type ChannelKey } from "@/lib/sources/sales-overview-model";

const round2 = (value: number | null) => (value == null ? null : Math.round(value * 100) / 100);

/** The velocity tiles, flavor table and monthly line of a sales page. Units stay blank where the crosswalk has no unit count. */
export async function velocitySheets(input: Record<string, string>, channel: ChannelKey): Promise<ExportSheet[]> {
  const { query, period, today } = parseSalesQuery({ ...input, channel });
  const partner = channel === "dsd" && query.partner ? normalizePartnerName(query.partner) || null : null;
  const report = await loadVelocity(velocityScope({ region: query.region, channel, partner, period, today }));
  if (report.state !== "ready") return [];
  const data = report.data;
  const cells = (cell: VelocityCell, days: number) => ({
    dollars: round2(velocityOf(cell, "dollars")),
    units: round2(velocityOf(cell, "units")),
    pods: cell.pods || Math.round(averagePods(cell, days) * 10) / 10,
    tooEarly: cell.tooEarly,
    revenue: cell.revenue,
  });
  const columns: ExportSheet["columns"] = [
    { key: "product", header: "Product", kind: "text" },
    { key: "flavor", header: "Flavor", kind: "text" },
    { key: "dollars", header: "Dollars per POD per week", kind: "number" },
    { key: "units", header: "Units per POD per week", kind: "number" },
    { key: "pods", header: "PODs (by month: average active PODs)", kind: "number" },
    { key: "tooEarly", header: "PODs too early (under 60 days)", kind: "number" },
    { key: "revenue", header: "Revenue counted", kind: "money" },
  ];
  return [
    {
      name: "Velocity",
      columns,
      rows: POD_KINDS.flatMap((kind) => [
        { product: POD_KIND_LABELS[kind], flavor: "All", ...cells(kindCell(data.rows, "all", kind), data.days) },
        ...velocityFlavors(data)
          .filter((group) => group.kind === kind)
          .flatMap((group) => group.rows)
          .filter((row) => row.item)
          .map((row) => ({ product: POD_KIND_LABELS[kind], flavor: row.item, ...cells(row, data.days) })),
      ]),
    },
    {
      name: "Velocity by month",
      columns: [{ key: "month", header: "Month", kind: "text" }, ...columns.filter((column) => column.key !== "flavor")],
      rows: data.months.flatMap((month) =>
        data.trend
          .filter((row) => row.month === month.key)
          .map((row) => ({ month: month.label, product: POD_KIND_LABELS[row.kind], ...cells(row, month.days) })),
      ),
    },
  ];
}
