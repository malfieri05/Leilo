import * as XLSX from "xlsx";
import { recordsFromValues } from "@/lib/sources/google/sheet-records";

export function recordsFromXlsx(buffer: Buffer, sheetTitle?: string | null) {
  const values = valuesFromXlsx(buffer, sheetTitle);
  return recordsFromValues(values);
}

export function valuesFromXlsx(buffer: Buffer, sheetTitle?: string | null): string[][] {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = resolveWorkbookSheetName(workbook.SheetNames, sheetTitle);
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  return rows.map((row) => row.map((cell) => String(cell ?? "")));
}

export function resolveWorkbookSheetName(sheetNames: string[], sheetTitle?: string | null) {
  if (!sheetNames.length) return null;
  const wanted = sheetTitle?.trim();
  if (!wanted) return sheetNames[0] ?? null;
  const exact = sheetNames.find((name) => name.trim().toLowerCase() === wanted.toLowerCase());
  if (exact) return exact;
  const partial = sheetNames.find((name) => name.trim().toLowerCase().includes(wanted.toLowerCase()));
  if (partial) return partial;
  throw new Error(
    `Workbook has no tab named "${wanted}". Found: ${sheetNames.slice(0, 8).join(", ")}${sheetNames.length > 8 ? "…" : ""}.`,
  );
}