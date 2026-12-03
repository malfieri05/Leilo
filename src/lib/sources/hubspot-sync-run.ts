import type { Sql } from "@/lib/db";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { fetchHubSpotStreamPage } from "@/lib/sources/connectors/hubspot";
import {
  applySliceResult,
  cursorObjectId,
  hubspotSyncMessage,
  initialHubSpotSyncState,
  type HubSpotSyncState,
} from "@/lib/sources/hubspot-sync-cursor";
import { emptyPull, persistBundle } from "@/lib/sources/persist";
import type { SyncResult } from "@/lib/sources/types";

export const HUBSPOT_SLICE_BUDGET_MS = 240_000;
const CONTACT_PAGE = 300;

export async function runHubSpotSyncSlice(sql: Sql, organizationId: string, syncRunId: string | null = null): Promise<SyncResult> {
  const token = hubspotAccessToken();
  if (!token) return { ok: false, message: "HUBSPOT_ACCESS_TOKEN is empty." };
  let cursor = await loadHubSpotSyncState(sql, organizationId);
  const deadline = Date.now() + HUBSPOT_SLICE_BUDGET_MS;
  const bundle = emptyPull("");
  bundle.skipRaw = true;
  let continueSync = true;

  while (Date.now() < deadline && continueSync) {
    const contactCompanyIds = cursor.stream === "contacts" ? await contactCompanyPage(sql, organizationId, cursor) : [];
    const page = await fetchHubSpotStreamPage(token, cursor, deadline, contactCompanyIds, contactCompanyIds.length < CONTACT_PAGE);
    bundle.accounts.push(...page.accounts);
    bundle.orders.push(...page.orders);
    bundle.hubspotContacts = [...(bundle.hubspotContacts ?? []), ...page.hubspotContacts];
    bundle.hubspotTickets = [...(bundle.hubspotTickets ?? []), ...page.hubspotTickets];
    if (page.hubspotTicketPipelines.length) bundle.hubspotTicketPipelines = page.hubspotTicketPipelines;
    const advanced = applySliceResult(cursor, { exhausted: page.exhausted, lastObjectId: page.lastObjectId });
    cursor = advanced.state;
    continueSync = advanced.continueSync;
    if (!page.exhausted) break;
  }

  bundle.rowCount = bundle.accounts.length + bundle.orders.length + (bundle.hubspotContacts?.length ?? 0) + (bundle.hubspotTickets?.length ?? 0);
  bundle.message = hubspotSyncMessage(cursor, continueSync);
  const wrote =
    bundle.accounts.length > 0 ||
    bundle.orders.length > 0 ||
    (bundle.hubspotContacts?.length ?? 0) > 0 ||
    (bundle.hubspotTickets?.length ?? 0) > 0 ||
    (bundle.hubspotTicketPipelines?.length ?? 0) > 0;
  if (wrote && syncRunId) {
    await persistBundle(sql, { organizationId, source: "hubspot", partner: "", syncRunId, bundle });
  }
  await saveHubSpotSyncState(sql, organizationId, cursor, bundle.message);
  return { ok: true, message: bundle.message, continue: continueSync };
}

export async function loadHubSpotSyncState(sql: Sql, organizationId: string): Promise<HubSpotSyncState> {
  const rows = await sql`
    SELECT mode, stream, last_object_id, watermark
    FROM hubspot_sync_state
    WHERE organization_id = ${organizationId}
  `;
  const row = rows[0];
  if (!row) return initialHubSpotSyncState();
  const mode = row.mode === "incremental" ? "incremental" : "backfill";
  const stream = isStream(row.stream) ? row.stream : "companies";
  return {
    mode,
    stream,
    lastObjectId: typeof row.last_object_id === "string" && row.last_object_id ? row.last_object_id : "0",
    watermark: row.watermark ? new Date(row.watermark as string | Date).toISOString() : null,
  };
}

export async function saveHubSpotSyncState(sql: Sql, organizationId: string, state: HubSpotSyncState, note: string) {
  await sql`
    INSERT INTO hubspot_sync_state (organization_id, mode, stream, last_object_id, watermark, note, updated_at)
    VALUES (
      ${organizationId},
      ${state.mode},
      ${state.stream},
      ${state.lastObjectId},
      ${state.watermark},
      ${note},
      now()
    )
    ON CONFLICT (organization_id)
    DO UPDATE SET
      mode = EXCLUDED.mode,
      stream = EXCLUDED.stream,
      last_object_id = EXCLUDED.last_object_id,
      watermark = EXCLUDED.watermark,
      note = EXCLUDED.note,
      updated_at = now()
  `;
}

async function contactCompanyPage(sql: Sql, organizationId: string, state: HubSpotSyncState) {
  const cursor = cursorObjectId(state.lastObjectId);
  const incremental = state.mode === "incremental" && state.watermark;
  const rows = incremental
    ? await sql`
        SELECT external_id
        FROM accounts
        WHERE organization_id = ${organizationId}
          AND source = 'hubspot'
          AND external_id ~ '^[0-9]+$'
          AND external_id::numeric > ${cursor}::numeric
          AND updated_at >= ${state.watermark}::timestamptz
        ORDER BY external_id::numeric
        LIMIT ${CONTACT_PAGE}
      `
    : await sql`
        SELECT external_id
        FROM accounts
        WHERE organization_id = ${organizationId}
          AND source = 'hubspot'
          AND external_id ~ '^[0-9]+$'
          AND external_id::numeric > ${cursor}::numeric
        ORDER BY external_id::numeric
        LIMIT ${CONTACT_PAGE}
      `;
  return rows.map((row) => String(row.external_id));
}

function isStream(value: unknown): value is HubSpotSyncState["stream"] {
  return value === "companies" || value === "orders_b" || value === "orders_k" || value === "orders_dsd" || value === "orders_u" || value === "tickets" || value === "contacts";
}
