import type { HubSpotSearchFilter } from "@/lib/sources/hubspot-order-map";

export const HUBSPOT_STREAMS = [
  "companies",
  "orders_b",
  "orders_k",
  "orders_dsd",
  "orders_u",
  "orders_reprally",
  "orders_faire",
  "tickets",
  "contacts",
] as const;

export type HubSpotStream = (typeof HUBSPOT_STREAMS)[number];
export type HubSpotSyncMode = "backfill" | "incremental";

export type HubSpotSyncState = {
  mode: HubSpotSyncMode;
  stream: HubSpotStream;
  lastObjectId: string;
  watermark: string | null;
};

const UNFI_CURSOR = "unfi:";
const WATERMARK_OVERLAP_MS = 10 * 60 * 1000;

export function initialHubSpotSyncState(): HubSpotSyncState {
  return { mode: "backfill", stream: "companies", lastObjectId: "0", watermark: null };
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
  const next = nextStream(state.stream);
  if (next) {
    return { state: { ...state, stream: next, lastObjectId: "0" }, continueSync: true };
  }
  return {
    state: {
      mode: "incremental",
      stream: "companies",
      lastObjectId: "0",
      watermark: new Date(now.getTime() - WATERMARK_OVERLAP_MS).toISOString(),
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
    case "tickets":
      return "tickets";
    case "contacts":
      return "contacts";
    default:
      return state.stream;
  }
}

export function hubspotSyncMessage(state: HubSpotSyncState, continueSync: boolean) {
  if (!continueSync) {
    const through = state.watermark ? `${state.watermark.slice(0, 16).replace("T", " ")}Z` : "now";
    return `HubSpot incremental OK through ${through}.`;
  }
  return `HubSpot ${state.mode} ${hubspotStreamLabel(state)} (cursor ${state.lastObjectId}). Sync again to continue.`;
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

function nextStream(stream: HubSpotStream): HubSpotStream | null {
  const index = HUBSPOT_STREAMS.indexOf(stream);
  if (index < 0 || index >= HUBSPOT_STREAMS.length - 1) return null;
  return HUBSPOT_STREAMS[index + 1] ?? null;
}
