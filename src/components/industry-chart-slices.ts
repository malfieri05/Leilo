import { flavorColor } from "@/lib/flavor-color";

/** Distinct hues so adjacent slices are easy to tell apart on the donut. */
const CHART_COLORS = [
  "#57c3ee",
  "#e89b5e",
  "#9cc57a",
  "#b9a7d6",
  "#f3b5b0",
  "#f2d98a",
  "#2fa9e6",
  "#d9b84a",
  "#8fb7a8",
  "#7f9fc4",
  "#c98a6b",
  "#a3b86c",
  "#c9a3c0",
];

const NEEDS_TYPE_COLOR = "#d4d4d8";
const OTHER_SLICE_COLOR = "#64748b";

function sliceColor(label: string, index: number) {
  if (isNeedsTypeLabel(label)) return NEEDS_TYPE_COLOR;
  if (label === "Other") return OTHER_SLICE_COLOR;
  return flavorColor(label) ?? CHART_COLORS[index % CHART_COLORS.length];
}

function isNeedsTypeLabel(label: string) {
  return label.trim().toLowerCase() === "needs a type";
}

export type IndustryChartSlice = { label: string; share: number; revenue: number; color: string };

export function mixChartSlices(
  rows: { label: string; revenue: number }[],
  total: number,
): IndustryChartSlice[] {
  const denom = total > 0 ? total : rows.reduce((sum, row) => sum + row.revenue, 0);
  return industryChartSlices(
    rows.map((row) => ({
      type: row.label,
      revenue: row.revenue,
      share: denom > 0 ? row.revenue / denom : 0,
    })),
  );
}

export function industryChartSlices(
  rows: { type: string; revenue: number; share: number }[],
  maxSlices = 8,
): IndustryChartSlice[] {
  const sorted = rows
    .filter((row) => row.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .map((row) => ({
      label: row.type.trim() || "Needs a type",
      revenue: row.revenue,
      share: row.share,
    }));

  if (sorted.length === 0) return [];

  const max = Math.max(2, maxSlices);
  if (sorted.length <= max) {
    return sorted.map((slice, index) => ({ ...slice, color: sliceColor(slice.label, index) }));
  }

  const head = sorted.slice(0, max - 1);
  const tail = sorted.slice(max - 1);
  const otherRevenue = tail.reduce((sum, row) => sum + row.revenue, 0);
  const otherShare = tail.reduce((sum, row) => sum + row.share, 0);
  return [
    ...head.map((slice, index) => ({ ...slice, color: sliceColor(slice.label, index) })),
    {
      label: "Other",
      revenue: otherRevenue,
      share: otherShare,
      color: sliceColor("Other", max - 1),
    },
  ];
}