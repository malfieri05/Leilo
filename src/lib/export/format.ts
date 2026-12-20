import { formatMoney } from "@/lib/format/money";
import type { ExportCell, ExportColumn, ExportSheet } from "@/lib/export/types";

export function formatExportCell(value: ExportCell, kind: ExportColumn["kind"]) {
  if (value == null || value === "") return "";
  if (kind === "money" && typeof value === "number") return formatMoney(value);
  if (kind === "percent" && typeof value === "number") return `${(value * 100).toFixed(1)}%`;
  if (kind === "date") return String(value).slice(0, 10);
  if (kind === "number" && typeof value === "number") return String(value);
  return String(value);
}

export function sheetsToCsv(sheets: ExportSheet[]) {
  const blocks = sheets.map((sheet) => {
    const lines = [sheet.columns.map((column) => csvEscape(column.header)).join(",")];
    for (const row of sheet.rows) {
      lines.push(sheet.columns.map((column) => csvEscape(formatExportCell(row[column.key] ?? null, column.kind))).join(","));
    }
    if (sheets.length > 1) return `${csvEscape(sheet.name)}\n${lines.join("\n")}`;
    return lines.join("\n");
  });
  return `${blocks.join("\n\n")}\n`;
}

function csvEscape(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function localDateStamp(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
