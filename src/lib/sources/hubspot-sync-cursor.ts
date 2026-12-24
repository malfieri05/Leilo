import { AIRGOODS_CREATED } from "@/lib/sources/hubspot-old-direct";
import type { HubSpotSearchFilter } from "@/lib/sources/hubspot-order-map";

export const HUBSPOT_STREAMS = [
  "companies",
  "orders_b",
  "orders_k",
  "orders_dsd",
  "orders_u",
  "orders_reprally",
  "orders_faire",
  "orders_fl",
  "orders_airgoods",
  "tickets",
  "contacts",
] as const;

export type HubSpotStream = (typeof HUBSPOT_STREAMS)[number];
export type HubSpotSyncMode = "backfill" | "incremental";

/**
 * Four lanes, each with its own saved place. Every sync reads orders first, then companies and tickets, then the old
 * Direct orders, then contacts, so a long contact read never holds up new orders.
 * The old Direct orders (hubspot-old-direct.ts) have their own lane so that they are read in full once, even where the
 * orders lane is already past its first full read.
 */
export const HUBSPOT_LANES = ["orders", "records", "old_direct", "contacts"] as const;
export type HubSpotLane = (typeof HUBSPOT_LANES)[number];

const LANE_STREAMS: Record<HubSpotLane, readonly HubSpotStream[]> = {
  orders: ["orders_b", "orders_k", "orders_dsd", "orders_u", "orders_reprally", "orders_faire"],
  old_direct: ["orders_fl", "orders_airgoods"],
  records: ["companies", "tickets"],
  contacts: ["contacts"],
};

export type HubSpotSyncState = {
  lane: HubSpotLane;
  mode: HubSpotSyncMode;
  stream: HubSpotStream;
  lastObjectId: string;
  /** Only rows changed at or after this are read once the first full read is done. */
  watermark: string | null;
  /** When the pass in progress began. Null between passes. */
  startedAt: string | null;
};

const UNFI_CURSOR = "unfi:";
const WATERMARK_OVERLAP_MS = 10 * 60 * 1000;
/** The old single cursor saved the time a pass ended, not when it began. Read back this far once to cover that. */
const LEGACY_LOOKBACK_MS = 24 * 60 * 60 * 1000;

export function initialHubSpotSyncState(lane: HubSpotLane): HubSpotSyncState {
  return { lane, mode: "backfill", stream: LANE_STREAMS[lane][0], lastObjectId: "0", watermark: null, startedAt: null };
}

/** The saved place of the single cursor every record type shared before lanes. */
export type LegacySyncState = { mode: string; stream: string; lastObjectId: string; watermark: string | null };

/** First state of a lane. Carries on from the old cursor, so nothing is read from scratch again. */
export function laneFromLegacy(lane: HubSpotLane, legacy: LegacySyncState | null): HubSpotSyncState {
  const first = initialHubSpotSyncState(lane);
  // The old cursor never read these orders.
  if (lane === "old_direct") return first;
  const at = legacy?.watermark ? Date.parse(legacy.watermark) : NaN;
  if (!legacy || legacy.mode !== "incremental" || !Number.isFinite(at)) return first;
  if (lane === "contacts" && legacy.stream === "contacts") {
    const watermark = new Date(at).toISOString();
    return { ...first, mode: "incremental", lastObjectId: legacy.lastObjectId, watermark, startedAt: watermark };
  }
  return { ...first, mode: "incremental", watermark: new Date(at - LEGACY_LOOKBACK_MS).toISOString() };
}

/** Marks when a pass begins. A pass already under way keeps its start. */
export function beginPass(state: HubSpotSyncState, now = new Date()): HubSpotSyncState {
  return state.startedAt ? state : { ...state, startedAt: now.toISOString() };
}

export function isLaneStream(lane: HubSpotLane, value: unknown): value is HubSpotStream {
  return (LANE_STREAMS[lane] as readonly unknown[]).includes(value);
}

export function isUnfiStoreCursor(cursor: string) {
  return cursor.startsWith(UNFI_CURSOR);
}

export function cursorObjectId(cursor: string) {
  const raw = isUnfiStoreCursor(cursor) ? cursor.slice(UNFI_CURSOR.length) : cursor;
  return raw || "0";
}

export function modifiedSinceFilter(state: HubSpotSyncState): HubSpotSearchFilter | null {
  if (state.mode !== "incremental" || !state.watermark) return null;
  const ms = Date.parse(state.watermark);
  if (!Number.isFinite(ms)) return null;
  return { propertyName: "hs_lastmodifieddate", operator: "GTE", value: String(ms) };
}

export function searchFiltersForState(state: HubSpotSyncState): HubSpotSearchFilter[] {
  const filters = [...streamFilters(state)];
  const modified = modifiedSinceFilter(state);
  if (modified) filters.push(modified);
  return filters;
}

export function applySliceResult(
  state: HubSpotSyncState,
  page: { exhausted: boolean; lastObjectId: string },
  now = new Date(),
): { state: HubSpotSyncState; continueSync: boolean } {
  if (!page.exhausted) {
    return {
      state: { ...state, lastObjectId: storedCursor(state, page.lastObjectId) },
      continueSync: true,
    };
  }
  if (state.stream === "orders_u" && !isUnfiStoreCursor(state.lastObjectId)) {
    return { state: { ...state, lastObjectId: `${UNFI_CURSOR}0` }, continueSync: true };
  }
  const next = nextStream(state.lane, state.stream);
  if (next) {
    return { state: { ...state, stream: next, lastObjectId: "0" }, continueSync: true };
  }
  // From when the pass began, not when it ended: a row changed while a long pass was running is read next time.
  const began = state.startedAt ? Date.parse(state.startedAt) : now.getTime();
  return {
    state: {
      ...initialHubSpotSyncState(state.lane),
      mode: "incremental",
      watermark: new Date(began - WATERMARK_OVERLAP_MS).toISOString(),
    },
    continueSync: false,
  };
}

export function hubspotStreamLabel(state: HubSpotSyncState) {
  if (state.stream === "orders_u" && isUnfiStoreCursor(state.lastObjectId)) return "UNFI store";
  switch (state.stream) {
    case "companies":
      return "companies";
    case "orders_b":
      return "#B-";
    case "orders_k":
      return "#K-";
    case "orders_dsd":
      return "#DSD-";
    case "orders_u":
      return "#U-";
    case "orders_reprally":
      return "RepRally";
    case "orders_faire":
      return "Faire";
    case "orders_fl":
      return "old #FL- orders";
    case "orders_airgoods":
      return "old Airgoods orders";
    case "tickets":
      return "tickets";
    case "contacts":
      return "contacts";
    default:
      return state.stream;
  }
}

function throughText(state: HubSpotSyncState) {
  return state.watermark ? `${state.watermark.slice(0, 16).replace("T", " ")}Z` : "now";
}

/** `unfinished` is the first lane that ran out of time, or null when every lane reached the end. */
export function hubspotSyncMessage(orders: HubSpotSyncState, unfinished: HubSpotSyncState | null) {
  // hubspot-last-sync.ts looks for this opening to date the last complete sync.
  if (!unfinished) return `HubSpot incremental OK through ${throughText(orders)}.`;
  const place = `${hubspotStreamLabel(unfinished)} (cursor ${unfinished.lastObjectId})`;
  if (unfinished.lane === "orders") return `HubSpot ${unfinished.mode} ${place}. The next sync carries on from there.`;
  return `HubSpot orders OK through ${throughText(orders)}. ${unfinished.mode} ${place} carries on in the next sync.`;
}

function streamFilters(state: HubSpotSyncState): HubSpotSearchFilter[] {
  if (state.stream === "orders_b") return [nameToken("#B-")];
  if (state.stream === "orders_k") return [nameToken("#K-")];
  if (state.stream === "orders_dsd") return [nameToken("#DSD-")];
  if (state.stream === "orders_u" && isUnfiStoreCursor(state.lastObjectId)) {
    return [{ propertyName: "hs_source_store", operator: "EQ", value: "UNFI" }];
  }
  if (state.stream === "orders_u") return [nameToken("#U-")];
  if (state.stream === "orders_reprally") {
    return [{ propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "RepRally" }];
  }
  if (state.stream === "orders_faire") {
    return [{ propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "Faire" }];
  }
  if (state.stream === "orders_fl") return [nameToken("#FL-")];
  if (state.stream === "orders_airgoods") {
    return [
      { propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "airgoods" },
      { propertyName: "hs_external_created_date", operator: "GTE", value: String(Date.parse(AIRGOODS_CREATED.from)) },
      { propertyName: "hs_external_created_date", operator: "LT", value: String(Date.parse(AIRGOODS_CREATED.before)) },
    ];
  }
  return [];
}

function nameToken(value: string): HubSpotSearchFilter {
  return { propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value };
}

function storedCursor(state: HubSpotSyncState, lastObjectId: string) {
  const id = lastObjectId || cursorObjectId(state.lastObjectId);
  if (state.stream === "orders_u" && isUnfiStoreCursor(state.lastObjectId)) return `${UNFI_CURSOR}${id}`;
  return id;
}

function nextStream(lane: HubSpotLane, stream: HubSpotStream): HubSpotStream | null {
  const streams = LANE_STREAMS[lane];
  const index = streams.indexOf(stream);
  return index < 0 ? null : (streams[index + 1] ?? null);
}
