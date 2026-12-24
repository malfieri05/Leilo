import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { arkBrainDocumentUrl } from "@/lib/sources/ark-brain/doc-config";

export type ArkBrainSnapshotView = {
  title: string;
  body: string;
  sourceUrl: string;
  driveModifiedAt: string | null;
  updatedAt: string | null;
  documentId: string;
};

export async function loadArkBrainBody(): Promise<string | null> {
  if (!hasDatabase()) return null;
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const snapshot = await readSnapshot(sql, organizationId);
  return snapshot?.body ?? null;
}

async function readSnapshot(sql: Sql, organizationId: string): Promise<ArkBrainSnapshotView | null> {
  const rows = await sql`
    SELECT document_id, title, body, source_url, drive_modified_at, updated_at
    FROM ark_brain_snapshots
    WHERE organization_id = ${organizationId}
    LIMIT 1
  `;
  const row = rows[0] as
    | {
        document_id: string;
        title: string;
        body: string;
        source_url: string;
        drive_modified_at: Date | string | null;
        updated_at: Date | string | null;
      }
    | undefined;
  if (!row) {
    return null;
  }
  const fallbackUrl = arkBrainDocumentUrl();
  return {
    documentId: row.document_id,
    title: row.title,
    body: row.body,
    sourceUrl: row.source_url?.trim() || fallbackUrl,
    driveModifiedAt: row.drive_modified_at ? new Date(row.drive_modified_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}