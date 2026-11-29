import { driveFolderUrl } from "@/lib/sources/google/drive-list";

/** Ivee caller workspace — shared with the ARK service account email. */
export const DEFAULT_IVEE_OUTBOUND_FOLDER_ID = "1Ppod6Fc-OQWREgC2rQ12pej5FPth7xPY";

export function iveeOutboundFolderUrl(): string {
  const id = process.env.GOOGLE_DRIVE_IVEE_OUTBOUND_FOLDER_ID?.trim() || DEFAULT_IVEE_OUTBOUND_FOLDER_ID;
  return driveFolderUrl(id);
}