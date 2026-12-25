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
import { syncKehePoDetails } from "@/lib/sources/kehe/po-details";
import { waitingOldDuplicatesNote } from "@/lib/sources/old-order-duplicates";
import { emptyPull, persistBundle, refreshDerivedTables } from "@/lib/sources/persist";
import { syncSelfDistribution } from "@/lib/sources/self-distribution";
import type { SyncResult } from "@/lib/sources/types";

const CONTACT_PAGE = 300;
const GEOCODE_MS = 30_000;
const KEHE_PO_MS = 15_000;
/** The sync route's maxDuration, and the time left for finishing the run after the KEHE PO step. */
const SLICE_MS = 300_000;
const FINISH_RESERVE_MS = 45_000;
/** Too little time left to read even one batch. */
const KEHE_PO_MIN_MS = 5_000;

export async function runHubSpotSyncSlice(sql: Sql, organizationId: string, syncRunId: string): Promise<SyncResult> {
  const sliceStart = Date.now();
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
  const poNote = await kehePoNote(sql, organizationId, token, Math.min(Date.now() + KEHE_PO_MS, sliceStart + SLICE_MS - FINISH_RESERVE_MS));
  return { ok: true, message: `${result.message}${note}${poNote}`, continue: result.continue };
}

/**
 * KEHE PO Notes and change log, skipped when the slice is near its time limit (the next sync picks them up). A failure is
 * reported in the message and never fails the sync.
 */
async function kehePoNote(sql: Sql, organizationId: string, token: string, deadlineMs: number) {
  if (deadlineMs - Date.now() < KEHE_PO_MIN_MS) return " KEHE PO details skipped: the sync was near its time limit.";
  try {
    return await syncKehePoDetails(sql, organizationId, token, deadlineMs);
  } catch (error) {
    return ` KEHE PO details not read: ${error instanceof Error ? error.message : String(error)}`;
  }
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
