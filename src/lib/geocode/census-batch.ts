import { createHash } from "node:crypto";
import { normalizeStateCode } from "@/lib/sources/landed-state";

/** US Census Geocoder, batch endpoint. Free, no key. Limits: 10,000 addresses per file. */
const BATCH_URL = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch";
const BENCHMARK = "Public_AR_Current";

/** Smaller than the 10,000 cap so one slow batch does not time out. */
export const CENSUS_BATCH_SIZE = 1000;
/** Pause between batches so we stay a polite, sequential client. */
export const CENSUS_BATCH_PAUSE_MS = 2000;

export type GeocodeInput = {
  accountId: string;
  address: string | null;
  region: string | null;
  postalCode: string | null;
};

export type GeocodeStatus = "matched" | "tie" | "no_match" | "no_address";
/** exact: Census matched the street. approximate: Census matched but flagged it Non_Exact. none: no usable point. */
export type GeocodeQuality = "exact" | "approximate" | "none";

export type GeocodeResult = {
  accountId: string;
  addressHash: string;
  inputAddress: string | null;
  status: GeocodeStatus;
  quality: GeocodeQuality;
  matchedAddress: string | null;
  lat: number | null;
  lng: number | null;
};

export type BatchAddress = { id: string; street: string; city: string; state: string; zip: string };

/** Street, city, state, zip as the Census wants them, or null when there is no street to look up. */
export function batchAddressFor(input: GeocodeInput): Omit<BatchAddress, "id"> | null {
  // Synced addresses read "street, city, state" (HubSpot) or "street, city, state, zip" (Shopify). With only two
  // parts there is no reliable city, so it stays blank and the state or zip carries the match.
  const chunks = (input.address ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const street = chunks[0] ?? "";
  const city = chunks.length >= 3 ? chunks[1] : "";
  const state = normalizeStateCode(input.region) ?? normalizeStateCode(chunks.at(-1) ?? "") ?? "";
  const zip = (input.postalCode ?? "").match(/\b\d{5}\b/)?.[0] ?? chunks.map((chunk) => chunk.match(/\b\d{5}\b/)?.[0]).find(Boolean) ?? "";
  if (!street) return null;
  // A bare zip, or a street line with no number and no zip, is not an address the Census can look up.
  if (/^\d{5}(-\d{4})?$/.test(street) || (!/\d/.test(street) && !zip)) return null;
  // Census needs a state or a zip alongside the street.
  if (!state && !zip) return null;
  return { street, city, state, zip };
}

export function addressHash(address: Omit<BatchAddress, "id"> | null) {
  const normalized = address
    ? [address.street, address.city, address.state, address.zip].map((part) => part.trim().toLowerCase()).join("|")
    : "";
  return createHash("sha1").update(normalized).digest("hex");
}

function csvField(value: string) {
  return `"${value.replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`;
}

export function buildBatchCsv(addresses: BatchAddress[]) {
  return addresses
    .map((a) => [a.id, a.street, a.city, a.state, a.zip].map(csvField).join(","))
    .join("\n");
}

/** Minimal CSV line reader for the Census response (quoted fields, no embedded newlines). */
export function parseCsvLine(line: string) {
  const out: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      out.push(field);
      field = "";
    } else field += char;
  }
  out.push(field);
  return out;
}

export type BatchRow = {
  id: string;
  status: Exclude<GeocodeStatus, "no_address">;
  quality: GeocodeQuality;
  matchedAddress: string | null;
  lat: number | null;
  lng: number | null;
};

/** Columns: id, input address, match status, match type, matched address, "lon,lat", tiger line id, side. */
export function parseBatchResponse(text: string): BatchRow[] {
  const rows: BatchRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = parseCsvLine(line);
    const id = cols[0]?.trim();
    if (!id) continue;
    const raw = (cols[2] ?? "").trim().toLowerCase();
    if (raw === "match") {
      const [lonText, latText] = (cols[5] ?? "").split(",");
      const lng = Number(lonText);
      const lat = Number(latText);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        const exact = (cols[3] ?? "").trim().toLowerCase() === "exact";
        rows.push({ id, status: "matched", quality: exact ? "exact" : "approximate", matchedAddress: cols[4]?.trim() || null, lat, lng });
        continue;
      }
      rows.push({ id, status: "no_match", quality: "none", matchedAddress: null, lat: null, lng: null });
    } else if (raw === "tie") {
      rows.push({ id, status: "tie", quality: "none", matchedAddress: null, lat: null, lng: null });
    } else {
      rows.push({ id, status: "no_match", quality: "none", matchedAddress: null, lat: null, lng: null });
    }
  }
  return rows;
}

export async function postCensusBatch(addresses: BatchAddress[], attempts = 3): Promise<BatchRow[]> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const form = new FormData();
      form.set("benchmark", BENCHMARK);
      form.set("addressFile", new Blob([buildBatchCsv(addresses)], { type: "text/csv" }), "addresses.csv");
      const response = await fetch(BATCH_URL, { method: "POST", body: form, signal: AbortSignal.timeout(170_000) });
      if (!response.ok) throw new Error(`Census batch geocoder returned ${response.status}`);
      return parseBatchResponse(await response.text());
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Census batch geocoder failed");
}
