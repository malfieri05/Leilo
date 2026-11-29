import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";
import { cityFromAccountAddress } from "@/lib/sources/sales-overview-model";

const STATE_CODES = new Set(Object.keys(US_STATE_CENTROID));

/** Place a HubSpot company that has no territory on a state centroid, nudged so pins do not stack. */
export function resolveHubSpotPin(input: { name: string; address: string | null; region: string | null }) {
  const state = normalizeState(input.region) ?? stateFromAddress(input.address);
  const city = cityFromAccountAddress(input.address);
  const code = state && US_STATE_CENTROID[state] ? state : null;
  const [baseLat, baseLng] = US_STATE_CENTROID[code ?? "TX"];
  const jitter = hashJitter(input.name || input.address || "pin");
  return {
    lat: round(baseLat + jitter.lat),
    lng: round(baseLng + jitter.lng),
    approximate: true,
    city,
    state: code,
  };
}

function normalizeState(value: string | null) {
  const code = value?.trim().toUpperCase() ?? "";
  return STATE_CODES.has(code) ? code : null;
}

function stateFromAddress(address: string | null) {
  const match = address?.match(/\b([A-Z]{2})\b(?=[^A-Z]*$)/);
  const code = match?.[1] ?? "";
  return STATE_CODES.has(code) ? code : null;
}

function hashJitter(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return {
    lat: ((hash % 70) - 35) / 100,
    lng: (((hash >> 7) % 70) - 35) / 100,
  };
}

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}
