export type ExportKind = "text" | "number" | "money" | "date" | "percent";

export type ExportColumn = {
  key: string;
  header: string;
  kind: ExportKind;
};

export type ExportCell = string | number | null;

export type ExportSheet = {
  name: string;
  columns: ExportColumn[];
  rows: Record<string, ExportCell>[];
};

export type ExportPayload =
  | { ok: true; page: string; region: string; period: string; sheets: ExportSheet[] }
  | { ok: false; message: string };
