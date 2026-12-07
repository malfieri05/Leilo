export type GoogleDocExport = {
  documentId: string;
  title: string;
  modifiedTime: string | null;
  body: string;
};

export async function exportGoogleDocPlainText(
  token: string,
  documentId: string,
  sharedWith?: string,
): Promise<GoogleDocExport> {
  const id = documentId.trim();
  const fields = new URLSearchParams({
    fields: "name,modifiedTime,mimeType",
    supportsAllDrives: "true",
  });
  const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?${fields}`;
  const metaResponse = await fetch(metaUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (metaResponse.status === 403 || metaResponse.status === 404) {
    const who = sharedWith ? ` ${sharedWith}` : " the Google service account";
    throw new Error(
      `The ARK Brain document could not be read (${metaResponse.status}). Share the Google Doc with${who} as Viewer (not a shortcut). Shared Drive files need that account on the drive.`,
    );
  }
  if (!metaResponse.ok) throw new Error(`Google Drive metadata failed (${metaResponse.status}).`);
  const meta = (await metaResponse.json()) as { name?: string; modifiedTime?: string; mimeType?: string };
  if (meta.mimeType && meta.mimeType !== "application/vnd.google-apps.document") {
    throw new Error("ARK Brain file id is not a Google Doc.");
  }

  const exportQuery = new URLSearchParams({
    mimeType: "text/plain",
    supportsAllDrives: "true",
  });
  const exportUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?${exportQuery}`;
  const exportResponse = await fetch(exportUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (!exportResponse.ok) throw new Error(`Google Doc export failed (${exportResponse.status}).`);
  const body = await exportResponse.text();
  if (!body.trim()) throw new Error("The ARK Brain document exported empty text.");
  return {
    documentId: id,
    title: meta.name?.trim() || "ARK Brain",
    modifiedTime: meta.modifiedTime ?? null,
    body,
  };
}