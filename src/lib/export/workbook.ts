import type { ExportSheet } from "@/lib/export/types";

export async function workbookBlob(sheets: ExportSheet[]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const header = sheet.columns.map((column) => column.header);
    const body = sheet.rows.map((row) =>
      sheet.columns.map((column) => {
        const value = row[column.key] ?? null;
        if (value == null || value === "") return null;
        if (column.kind === "date" && typeof value === "string") {
          const day = value.slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
            const [year, month, date] = day.split("-").map(Number);
            return new Date(year, month - 1, date);
          }
        }
        return value;
      }),
    );
    const worksheet = XLSX.utils.aoa_to_sheet([header, ...body]);
    sheet.rows.forEach((row, rowIndex) => {
      sheet.columns.forEach((column, columnIndex) => {
        const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex + 1, c: columnIndex })];
        if (!cell) return;
        if (column.kind === "money") cell.z = '"$"#,##0';
        if (column.kind === "percent") cell.z = "0.0%";
        if (column.kind === "date") cell.z = "yyyy-mm-dd";
        if (column.kind === "number") cell.z = "#,##0.##";
      });
    });
    const name = sheet.name.replace(/[\\/?*[\]]/g, " ").slice(0, 31) || "Sheet";
    XLSX.utils.book_append_sheet(book, worksheet, name);
  }
  const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
