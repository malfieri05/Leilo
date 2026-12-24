import { a1Range, resolveSheetTitle, valuesToCsv } from "@/lib/sources/google-sheets/sheet-values";
import { downloadDriveFile } from "@/lib/sources/google/drive-download";
import { isSpinsDataFile, listDriveChildren, type DriveFile } from "@/lib/sources/google/drive-list";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import { valuesFromXlsx } from "@/lib/sources/google/xlsx-records";
import { parseKeheStockStatus } from "@/lib/sources/kehe/parse-stock-status";
import {
  KEHE_STOCK_INVENTORY_TAB,
  keheStockDriveFolderId,
  keheStockDriveLive,
} from "@/lib/sources/kehe/stock-drive-connection";
import type { PullResult } from "@/lib/sources/types";

const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const GOOGLE_SHEET_MIME = "application/vnd.google-apps.spreadsheet";

type SheetValues = { values?: string[][] };

export function keheStockDriveConfigured() {
  return keheStockDriveLive();
}

export async function pullKeheStockFromDrive(): Promise<PullResult> {
  if (!keheStockDriveConfigured()) {
    throw new Error("Set GOOGLE_SERVICE_ACCOUNT_JSON and share the KEHE stock Drive folder with that account.");
  }

  const account = readServiceAccount();
  const token = await googleAccessToken(account, [GOOGLE_SCOPE.drive, GOOGLE_SCOPE.sheets]);
  const folderId = keheStockDriveFolderId();
  const listed = await listDriveChildren(token, folderId);
  const files = listed.filter(isSpinsDataFile);
  const latest = pickNewestStockFile(files);
  if (!latest) {
    const visible = await stockFolderVisible(token, folderId);
    if (!visible) {
      throw new Error(
        `The KEHE stock Drive folder is not visible to ${account.client_email}. Share that folder with the service account as Viewer.`,
      );
    }
    throw new Error(
      "No Google Sheets or Excel stock reports were found in the KEHE stock Drive folder. Share the folder with the service account.",
    );
  }

  const values = await readInventoryTab(token, latest, account.client_email);
  const result = parseKeheStockStatus(valuesToCsv(values));
  result.message = `${latest.name} tab "${KEHE_STOCK_INVENTORY_TAB}": ${result.message}`;
  result.raw.push({
    kind: "reference",
    externalId: latest.id,
    payload: {
      fileId: latest.id,
      fileName: latest.name,
      modifiedTime: latest.modifiedTime,
      tab: KEHE_STOCK_INVENTORY_TAB,
    },
  });
  return result;
}

export function pickNewestStockFile(files: DriveFile[]) {
  if (files.length === 0) return null;
  return [...files].sort((a, b) => {
    const dateDiff = fileSortDate(b).localeCompare(fileSortDate(a));
    if (dateDiff !== 0) return dateDiff;
    return b.modifiedTime.localeCompare(a.modifiedTime);
  })[0] ?? null;
}

export function fileSortDate(file: DriveFile) {
  return parseDateFromName(file.name) ?? file.modifiedTime.slice(0, 10);
}

export function parseDateFromName(name: string) {
  const iso = name.match(/(20\d{2})[-_.](\d{1,2})[-_.](\d{1,2})/);
  if (iso) {
    const [, year, month, day] = iso;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const us = name.match(/(\d{1,2})[-_.](\d{1,2})[-_.](20\d{2})/);
  if (us) {
    const [, month, day, year] = us;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const short = name.match(/(?:^|[^\d])(\d{1,2})[-_.](\d{1,2})[-_.](\d{2})(?:[^\d]|$)/);
  if (short) {
    const [, month, day, year] = short;
    return `20${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return null;
}

async function stockFolderVisible(token: string, folderId: string) {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return response.ok;
}

/** The raw KeHE "Inventory Stock Status" tab of one report, as cell text. */
export async function readInventoryTab(token: string, file: DriveFile, clientEmail: string) {
  if (file.mimeType === EXCEL_MIME) {
    const buffer = await downloadDriveFile(token, file.id);
    return valuesFromXlsx(buffer, KEHE_STOCK_INVENTORY_TAB);
  }
  if (file.mimeType === GOOGLE_SHEET_MIME) {
    const tab = await resolveInventorySheetTitle(token, file.id);
    return readSheetValues(token, file.id, clientEmail, file.name, a1Range(tab, "ZZ"));
  }
  throw new Error(`Unsupported stock file type for ${file.name}.`);
}

async function resolveInventorySheetTitle(token: string, spreadsheetId: string) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Could not read spreadsheet tabs (${response.status}).`);
  const body = (await response.json()) as { sheets?: { properties?: { title?: string } }[] };
  const titles = (body.sheets ?? []).map((sheet) => sheet.properties?.title?.trim() ?? "").filter(Boolean);
  const exact = titles.find((title) => title.toLowerCase() === KEHE_STOCK_INVENTORY_TAB.toLowerCase());
  if (exact) return exact;
  const partial = titles.find((title) => title.toLowerCase().includes("inventory stock status"));
  if (partial) return partial;
  // Last resort: honor an explicit env tab name if the Drive file still uses the old sheet layout.
  try {
    return await resolveSheetTitle(token, spreadsheetId, {
      title: process.env.GOOGLE_SHEET_KEHE_STOCK_TAB?.trim() || null,
      gid: (() => {
        const raw = process.env.GOOGLE_SHEET_KEHE_STOCK_GID?.trim() ?? "";
        const gid = raw ? Number(raw) : null;
        return gid != null && Number.isFinite(gid) ? gid : null;
      })(),
    });
  } catch {
    throw new Error(
      `Spreadsheet has no "${KEHE_STOCK_INVENTORY_TAB}" tab. Found: ${titles.slice(0, 8).join(", ")}${titles.length > 8 ? "…" : ""}.`,
    );
  }
}

async function readSheetValues(token: string, id: string, email: string, label: string, range: string) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${encodeURIComponent(range)}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 403 || response.status === 404) {
    throw new Error(`${label} could not be read (${response.status}). Share the file with ${email} as Viewer.`);
  }
  if (!response.ok) throw new Error(`${label} request failed (${response.status}).`);
  const body = (await response.json()) as SheetValues;
  return body.values ?? [];
}
