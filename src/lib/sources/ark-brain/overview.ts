import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { arkBrainDocumentUrl } from "@/lib/sources/ark-brain/doc-config";

export type ArkBrainSnapshotView = {
  title: string;
  body: string;
  sourceUrl: string;
  driveModifiedAt: string | null;
  updatedAt: string | null;
  documentId: string;
};

export type ArkBrainOverview = {
  configured: boolean;
  snapshot: ArkBrainSnapshotView | null;
  error: string | null;
};

export async function loadArkBrainOverview(): Promise<ArkBrainOverview> {
  const meta = await loadArkBrainMeta();
  if (!meta.snapshot) return meta;
  const body = await loadArkBrainBody();
  return {
    ...meta,
    snapshot: meta.snapshot ? { ...meta.snapshot, body: body ?? "" } : null,
  };
}

export async function loadArkBrainMeta(): Promise<ArkBrainOverview> {
  const configured = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
  if (!hasDatabase()) {
    return { configured, snapshot: null, error: "DATABASE_URL is not set." };
  }
  const sql = getSql();
  if (!sql) return { configured, snapshot: null, error: "Database is not available." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const snapshot = await readSnapshot(sql, organizationId, false);
    return { configured, snapshot, error: null };
  } catch (error) {
    return { configured, snapshot: null, error: publicError(error) };
  }
}

export async function loadArkBrainBody(): Promise<string | null> {
  if (!hasDatabase()) return null;
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const snapshot = await readSnapshot(sql, organizationId, true);
  return snapshot?.body ?? null;
}

async function readSnapshot(sql: Sql, organizationId: string, includeBody: boolean): Promise<ArkBrainSnapshotView | null> {
  const rows = includeBody
    ? await sql`
        SELECT document_id, title, body, source_url, drive_modified_at, updated_at
        FROM ark_brain_snapshots
        WHERE organization_id = ${organizationId}
        LIMIT 1
      `
    : await sql`
        SELECT document_id, title, '' AS body, source_url, drive_modified_at, updated_at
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