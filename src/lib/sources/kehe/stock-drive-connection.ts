import { googleServiceAccountConfigured } from "@/lib/sources/google/service-account";
import { driveFolderUrl } from "@/lib/sources/google/drive-list";

/** Dated KEHE Stock Status reports (Inventory Stock Status tab). */
export const DEFAULT_KEHE_STOCK_DRIVE_FOLDER_ID = "1_sJ0dV2RHUoLAP07KgbeIvzOWhPI9tEp";

/** Its "Archive" subfolder, where older dated reports are moved. */
export const DEFAULT_KEHE_STOCK_ARCHIVE_FOLDER_ID = "1eSUAFeCSQfetpQAvAqJfQ67XTt01Etre";

export const KEHE_STOCK_INVENTORY_TAB = "Inventory Stock Status";

export function keheStockArchiveFolderId() {
  return process.env.GOOGLE_DRIVE_KEHE_STOCK_ARCHIVE_FOLDER_ID?.trim() || DEFAULT_KEHE_STOCK_ARCHIVE_FOLDER_ID;
}

export function keheStockDriveFolderId() {
  return process.env.GOOGLE_DRIVE_KEHE_STOCK_FOLDER_ID?.trim() || DEFAULT_KEHE_STOCK_DRIVE_FOLDER_ID;
}

export function keheStockDriveLive() {
  return googleServiceAccountConfigured() && Boolean(keheStockDriveFolderId());
}

export function keheStockDriveFolderLink() {
  return driveFolderUrl(keheStockDriveFolderId());
}
