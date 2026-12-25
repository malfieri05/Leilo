import type { Sql } from "@/lib/db";
import {
  formatHubSpotFailure,
  hubspotAuthHeaders,
  hubspotFetchWithRetry,
  hubspotObjectsUrl,
  readHubSpotError,
} from "@/lib/sources/hubspot-api";
import { KEHE_PO_CANCELLED_STAGES, KEHE_PO_NOT_A_PO_TAGS } from "@/config/kehe-po";

const BATCH = 100;

/** SQL for a KEHE PO order row `o`: a #B- order sold to KEHE that is not a sample or replacement. */
export function kehePoOrderSql(alias = "o") {
  const words = KEHE_PO_NOT_A_PO_TAGS.join("|");
  return `${alias}.source = 'hubspot' AND ${alias}.ordering_method = 'KEHE' AND ${alias}.direction = 'to'
    AND ${alias}.hubspot_order_name ~* '^#?B-' AND ${alias}.hubspot_object_id IS NOT NULL
    AND ${alias}.tags !~* '\\m(${words})\\M'`;
}

/**
 * SQL: the PO is paid, or cancelled (a cancelled PO has no revenue). A $0 order that is not cancelled is a sample or
 * replacement even without the tag. `details` is the kehe_po_details alias.
 */
export function kehePoPaidOrCancelledSql(alias = "o", details = "d") {
  const stages = [...KEHE_PO_CANCELLED_STAGES].map((stage) => `'${stage}'`).join(", ");
  return `(${alias}.revenue > 0 OR ${alias}.pipeline_stage IN (${stages}) OR COALESCE(${details}.canceled, false))`;
}

type DetailRow = { id: string; note: string | null; canceled: boolean };

/**
 * After a HubSpot sync: read Notes and Is Canceled (read only) for KEHE POs that are new or were saved again since they
 * were last read, then add a change-log row for every PO whose stage, cancel flag or line quantities changed. Stops
 * at the deadline; the next sync carries on. Returns a short note for the sync message.
 */
export async function syncKehePoDetails(sql: Sql, organizationId: string, token: string, deadlineMs: number) {
  const due = await sql.query(
    `SELECT o.hubspot_object_id AS id
     FROM orders o
     LEFT JOIN kehe_po_details d ON d.organization_id = o.organization_id AND d.hubspot_object_id = o.hubspot_object_id
     WHERE o.organization_id = $1 AND ${kehePoOrderSql("o")} AND (d.read_at IS NULL OR o.updated_at > d.read_at)
     ORDER BY o.hubspot_object_id`,
    [organizationId],
  );
  const ids = due.map((row) => String(row.id));
  let read = 0;
  for (let index = 0; index < ids.length && Date.now() < deadlineMs; index += BATCH) {
    const rows = await readDetails(token, ids.slice(index, index + BATCH));
    if (rows.length) {
      await sql.query(
        `INSERT INTO kehe_po_details (organization_id, hubspot_object_id, note, canceled, read_at)
         SELECT $1, x.id, x.note, x.canceled, now()
         FROM jsonb_to_recordset($2::jsonb) AS x(id text, note text, canceled boolean)
         ON CONFLICT (organization_id, hubspot_object_id)
         DO UPDATE SET note = EXCLUDED.note, canceled = EXCLUDED.canceled, read_at = now()`,
        [organizationId, JSON.stringify(rows)],
      );
    }
    read += rows.length;
  }
  const changed = await recordChanges(sql, organizationId);
  const parts = [read ? `${read} read` : "", changed ? `${changed} changed` : ""].filter(Boolean);
  return parts.length ? ` KEHE POs: ${parts.join(", ")}.` : "";
}

async function readDetails(token: string, ids: string[]): Promise<DetailRow[]> {
  // Two attempts at most: one wait on a rate limit, so the step stays inside the sync's time limit.
  const response = await hubspotFetchWithRetry(hubspotObjectsUrl("orders", "/batch/read"), {
    method: "POST",
    headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ properties: ["hs_order_note", "hs_is_canceled"], inputs: ids.map((id) => ({ id })) }),
  }, 2);
  if (!response.ok) {
    throw new Error(formatHubSpotFailure("HubSpot KEHE PO read failed", response.status, await readHubSpotError(response)));
  }
  const body = (await response.json()) as { results?: { id?: string; properties?: Record<string, string | null> }[] };
  return (body.results ?? [])
    .filter((row) => row.id)
    .map((row) => ({
      id: String(row.id),
      note: (row.properties?.hs_order_note ?? "").trim() || null,
      canceled: /^(true|1|yes)$/i.test((row.properties?.hs_is_canceled ?? "").trim()),
    }));
}

/** Adds a change-log row for each PO whose stage, cancel flag or line quantities differ from its last row. */
async function recordChanges(sql: Sql, organizationId: string) {
  const rows = await sql.query(
    `WITH current AS (
       SELECT o.hubspot_object_id AS id, o.pipeline_stage AS stage, COALESCE(d.canceled, false) AS canceled,
              COALESCE((SELECT jsonb_object_agg(x.name, x.qty)
                        FROM (SELECT l.line_name AS name, SUM(COALESCE(l.quantity, 0)) AS qty
                              FROM order_lines l WHERE l.order_id = o.id AND l.line_name IS NOT NULL
                              GROUP BY l.line_name) x), '{}'::jsonb) AS lines
       FROM orders o
       LEFT JOIN kehe_po_details d ON d.organization_id = o.organization_id AND d.hubspot_object_id = o.hubspot_object_id
       WHERE o.organization_id = $1 AND ${kehePoOrderSql("o")}
     ),
     latest AS (
       SELECT DISTINCT ON (hubspot_object_id) hubspot_object_id AS id, stage, canceled, lines
       FROM kehe_po_changes WHERE organization_id = $1
       ORDER BY hubspot_object_id, seen_at DESC
     )
     INSERT INTO kehe_po_changes (organization_id, hubspot_object_id, seen_at, stage, canceled, lines)
     SELECT $1, c.id, now(), c.stage, c.canceled, c.lines
     FROM current c LEFT JOIN latest l ON l.id = c.id
     WHERE l.id IS NULL OR l.stage IS DISTINCT FROM c.stage OR l.canceled IS DISTINCT FROM c.canceled OR l.lines <> c.lines
     RETURNING hubspot_object_id`,
    [organizationId],
  );
  return rows.length;
}
