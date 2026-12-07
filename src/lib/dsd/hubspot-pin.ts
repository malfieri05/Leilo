import { normalizeStateCode } from "@/lib/sources/landed-state";
import { cityFromAccountAddress } from "@/lib/sources/sales-overview-model";

const CENSUS_GEOCODE = "https://geocoding.geo.census.gov/geocoder/locations";

/** One-line US address for the Census geocoder. Null when street and zip are both missing. */
export function hubspotPinQuery(input: {
  address: string | null;
  region: string | null;
  postalCode: string | null;
}) {
  const address = input.address?.trim() || "";
  const zip = input.postalCode?.trim() || "";
  const region = input.region?.trim() || "";
  if (!address && !zip) return null;
  const parts = [address];
  if (zip && !address.includes(zip)) parts.push(zip);
  if (!address && region) parts.push(region);
  return parts.filter(Boolean).join(" ");
}

export function hubspotAddressParts(input: {
  address: string | null;
  region: string | null;
  postalCode: string | null;
}) {
  const chunks = (input.address ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const zip = input.postalCode?.trim() || zipFrom(chunks.at(-1) ?? "") || "";
  const street = chunks[0] || "";
  const city = chunks.length >= 3 ? chunks[1] : cityFromAccountAddress(input.address) || "";
  const state =
    normalizeStateCode(input.region) ??
    normalizeStateCode(chunks.at(-1) ?? "") ??
    normalizeStateCode(chunks.at(-2) ?? "") ??
    "";
  return { street, city, state, zip, oneline: hubspotPinQuery(input) };
}

export function censusMatch(body: unknown): { lat: number; lng: number } | null {
  const matches = (body as { result?: { addressMatches?: { coordinates?: { x?: unknown; y?: unknown } }[] } })?.result
    ?.addressMatches;
  const point = matches?.[0]?.coordinates;
  const lat = Number(point?.y);
  const lng = Number(point?.x);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

/** Street-level pin from HubSpot address fields. No state-centroid fallback. */
export async function geocodeHubSpotPin(input: {
  address: string | null;
  region: string | null;
  postalCode: string | null;
}) {
  const parts = hubspotAddressParts(input);
  if (!parts.oneline) return null;
  return (await censusOneline(parts.oneline)) ?? (await censusStructured(parts));
}

async function censusOneline(address: string) {
  const url = `${CENSUS_GEOCODE}/onelineaddress?address=${encodeURIComponent(address)}&benchmark=Public_AR_Current&format=json`;
  return censusFetch(url);
}

async function censusStructured(parts: { street: string; city: string; state: string; zip: string }) {
  if (!parts.street || !parts.state) return null;
  const query = new URLSearchParams({
    street: parts.street,
    city: parts.city,
    state: parts.state,
    zip: parts.zip,
    benchmark: "Public_AR_Current",
    format: "json",
  });
  return censusFetch(`${CENSUS_GEOCODE}/address?${query.toString()}`);
}

async function censusFetch(url: string) {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return censusMatch(await response.json());
  } catch {
    return null;
  }
}

function zipFrom(value: string) {
  const match = value.match(/\b(\d{5})(?:-\d{4})?\b/);
  return match?.[1] ?? "";
}
