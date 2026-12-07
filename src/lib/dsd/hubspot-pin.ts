import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import { cityFromAccountAddress } from "@/lib/sources/sales-overview-model";

/** Company state, nudged so pins in the same state do not stack. No US state means no pin. */
export function resolveHubSpotPin(input: {
  name: string;
  address: string | null;
  region: string | null;
  /** Territory state, used only when the company itself has none. */
  fallbackState?: string | null;
}) {
  const city = cityFromAccountAddress(input.address);
  const state =
    normalizeStateCode(input.region) ?? stateFromAddress(input.address) ?? normalizeStateCode(input.fallbackState);
  const base = state ? US_STATE_CENTROID[state] : null;
  if (!base) return { lat: null, lng: null, approximate: true, city, state: null };
  const jitter = hashJitter(input.name || input.address || "pin");
  return {
    lat: round(base[0] + jitter.lat),
    lng: round(base[1] + jitter.lng),
    approximate: true,
    city,
    state,
  };
}

function stateFromAddress(address: string | null) {
  const tail = address?.split(",").at(-1) ?? "";
  return normalizeStateCode(tail);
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
