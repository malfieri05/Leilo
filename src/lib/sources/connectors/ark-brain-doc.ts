import { arkBrainDocumentId, arkBrainDocumentUrl } from "@/lib/sources/ark-brain/doc-config";
import { exportGoogleDocPlainText } from "@/lib/sources/google/export-doc";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import { emptyPull } from "@/lib/sources/persist";
import type { ArkBrainSnapshotDraft, PullResult } from "@/lib/sources/types";

export async function pullArkBrainDoc(): Promise<PullResult> {
  const account = readServiceAccount();
  const documentId = arkBrainDocumentId();
  const token = await googleAccessToken(account, [GOOGLE_SCOPE.drive]);
  const exported = await exportGoogleDocPlainText(token, documentId, account.client_email);
  const snapshot: ArkBrainSnapshotDraft = {
    documentId: exported.documentId,
    title: exported.title,
    body: exported.body,
    driveModifiedAt: exported.modifiedTime,
    sourceUrl: arkBrainDocumentUrl(),
  };
  const chars = exported.body.length;
  return {
    ...emptyPull(""),
    arkBrainSnapshot: snapshot,
    rowCount: 1,
    message: `ARK Brain "${exported.title}" synced (${chars.toLocaleString()} characters). Last edited in Drive: ${exported.modifiedTime?.slice(0, 10) ?? "unknown"}.`,
  };
}