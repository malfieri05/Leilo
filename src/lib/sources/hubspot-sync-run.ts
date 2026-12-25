import type { Sql } from "@/lib/db";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { fetchHubSpotStreamPage } from "@/lib/sources/connectors/hubspot";
import {
  cursorObjectId,
  initialHubSpotSyncState,
  isLaneStream,
  laneFromLegacy,
  type HubSpotLane,
  type HubSpotSyncState,
} from "@/lib/sources/hubspot-sync-cursor";
import { runHubSpotLanes } from "@/lib/sources/hubspot-sync-lanes";
import { waitingOldDuplicatesNote } from "@/lib/sources/old-order-duplicates";
import { emptyPull, persistBundle, refreshDerivedTables } from "@/lib/sources/persist";
import { syncSelfDistribution } from "@/lib/sources/self-distribution";
import type { SyncResult } from "@/lib/sources/types";

const CONTACT_PAGE = 300;
const GEOCODE_MS = 30_000;

export async function runHubSpotSyncSlice(sql: Sql, organizationId: string, syncRunId: string): Promise<SyncResult> {
  const token = hubspotAccessToken();
  if (!token) return { ok: false, message: "HUBSPOT_ACCESS_TOKEN is empty." };
  const result = await runHubSpotLanes({
    load: (lane) => loadLane(sql, organizationId, lane),
    fetch: async (state, deadline) => {
      const companyIds = state.stream === "contacts" ? await contactCompanyPage(sql, organizationId, state) : [];
      return fetchHubSpotStreamPage(token, state, deadline, companyIds, companyIds.length < CONTACT_PAGE);
    },
    save: (page) => {
      const bundle = { ...emptyPull(""), ...page, skipRaw: true, deferDerived: true };
      return persistBundle(sql, { organizationId, source: "hubspot", partner: "", syncRunId, bundle });
    },
    saveState: (state) => saveLane(sql, organizationId, state),
    derive: async () => {
      // Before the map pins, which cover the stores it adds. A failed read keeps the marks from the last sync.
      await syncSelfDistribution(sql, organizationId, token).catch((error: unknown) => {
        console.error("Self-Distribution skipped:", error instanceof Error ? error.message : error);
      });
      await refreshDerivedTables(sql, organizationId, GEOCODE_MS);
    },
  });
  // Everything is saved by now, so a problem reading the note must not report the sync as failed.
  const note = await waitingOldDuplicatesNote(sql, organizationId).catch(() => "");
  return { ok: true, message: `${result.message}${note}`, continue: result.continue };
}

async function loadLane(sql: Sql, organizationId: string, lane: HubSpotLane): Promise<HubSpotSyncState> {
  const rows = await sql`
    SELECT mode, stream, last_object_id, watermark, started_at
    FROM hubspot_sync_lanes
    WHERE organization_id = ${organizationId} AND lane = ${lane}
  `;
  const row = rows[0];
  if (row) {
    const first = initialHubSpotSyncState(lane);
    const known = isLaneStream(lane, row.stream);
    return {
      lane,
      mode: row.mode === "incremental" ? "incremental" : "backfill",
      stream: known ? row.stream : first.stream,
      lastObjectId: known && typeof row.last_object_id === "string" && row.last_object_id ? row.last_object_id : "0",
      watermark: iso(row.watermark),
      startedAt: iso(row.started_at),
    };
  }
  const old = (await sql`
    SELECT mode, stream, last_object_id, watermark FROM hubspot_sync_state WHERE organization_id = ${organizationId}
  `)[0];
  return laneFromLegacy(
    lane,
    old
      ? { mode: String(old.mode), stream: String(old.stream), lastObjectId: String(old.last_object_id || "0"), watermark: iso(old.watermark) }
      : null,
  );
}

async function saveLane(sql: Sql, organizationId: string, state: HubSpotSyncState) {
  await sql`
    INSERT INTO hubspot_sync_lanes (organization_id, lane, mode, stream, last_object_id, watermark, started_at, updated_at)
    VALUES (
      ${organizationId}, ${state.lane}, ${state.mode}, ${state.stream}, ${state.lastObjectId},
      ${state.watermark}, ${state.startedAt}, now()
    )
    ON CONFLICT (organization_id, lane)
    DO UPDATE SET
      mode = EXCLUDED.mode,
      stream = EXCLUDED.stream,
      last_object_id = EXCLUDED.last_object_id,
      watermark = EXCLUDED.watermark,
      started_at = EXCLUDED.started_at,
      updated_at = now()
  `;
}

/** Companies whose contacts are read next, in id order. */
async function contactCompanyPage(sql: Sql, organizationId: string, state: HubSpotSyncState) {
  const since = state.mode === "incremental" ? state.watermark : null;
  const rows = await sql`
    SELECT external_id
    FROM accounts
    WHERE organization_id = ${organizationId}
      AND source = 'hubspot'
      AND external_id ~ '^[0-9]+$'
      AND external_id::numeric > ${cursorObjectId(state.lastObjectId)}::numeric
      AND (${since}::timestamptz IS NULL OR updated_at >= ${since}::timestamptz)
    ORDER BY external_id::numeric
    LIMIT ${CONTACT_PAGE}
  `;
  return rows.map((row) => String(row.external_id));
}

function iso(value: unknown) {
  return value ? new Date(value as string | Date).toISOString() : null;
}
