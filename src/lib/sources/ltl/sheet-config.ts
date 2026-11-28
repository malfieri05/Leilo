import { googleSheetEditUrl } from "@/lib/sources/google-sheet-feeds";

/** Client LTL workbook — tab "BOLs for TLs" (gid 1098478317). KEHE POs tab is out of scope. */
export const LTL_SHEET_DEFAULTS = {
  sheetId: "1viANVX4mkdJvGksUwdufslMZlLgyKTGj39HYR2V96Zo",
  tabGid: 1098478317,
  tabTitle: "BOLs for TLs",
} as const;

export function ltlSheetId() {
  return process.env.GOOGLE_SHEET_LTL_ID?.trim() || LTL_SHEET_DEFAULTS.sheetId;
}

export function ltlTabHint() {
  const gidRaw = process.env.GOOGLE_SHEET_LTL_GID?.trim() ?? "";
  const gid = gidRaw ? Number(gidRaw) : LTL_SHEET_DEFAULTS.tabGid;
  return {
    title: process.env.GOOGLE_SHEET_LTL_TAB?.trim() || LTL_SHEET_DEFAULTS.tabTitle,
    gid: Number.isFinite(gid) ? gid : LTL_SHEET_DEFAULTS.tabGid,
  };
}

export function ltlSheetEditUrl() {
  const gid = process.env.GOOGLE_SHEET_LTL_GID?.trim() || String(LTL_SHEET_DEFAULTS.tabGid);
  return googleSheetEditUrl(ltlSheetId(), gid);
}