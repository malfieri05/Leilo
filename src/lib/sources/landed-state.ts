import { warehouseAccountSql } from "@/lib/sources/direct-model";
import { regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/** Full HubSpot State values we accept, besides a two-letter code. */
const STATE_NAMES: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  "washington dc": "DC",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
};

const STATE_LABELS: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(STATE_NAMES).map(([name, code]) => [
      code,
      name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(/\bOf\b/g, "of"),
    ]),
  ),
  PR: "Puerto Rico",
  VI: "U.S. Virgin Islands",
};

/** Full state name for a code or HubSpot state value. Other places keep their own label. */
export function stateDisplayName(value: string | null | undefined) {
  const raw = value?.trim() ?? "";
  if (!raw) return "Unknown";
  const code = normalizeStateCode(raw);
  if (!code) return raw;
  return STATE_LABELS[code] ?? code;
}

/** Two-letter state, or null when the value is blank or not a state. */
export function normalizeStateCode(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  const cleaned = trimmed
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+[0-9]{5}(?:-[0-9]{4})?\s*$/, "")
    .trim();
  if (/^[A-Z]{2}$/.test(cleaned)) return cleaned;
  const key = cleaned.toLowerCase().replace(/\s+/g, " ");
  return STATE_NAMES[key] ?? null;
}

/** Postgres helper. `ensureSchema` installs it. Strips a trailing ZIP before matching. */
export function arkStateCodeFunctionSql() {
  const whens = Object.entries(STATE_NAMES)
    .map(([name, code]) => `WHEN cleaned = '${name.toUpperCase().replace(/'/g, "''")}' THEN '${code}'`)
    .join("\n      ");
  return `CREATE OR REPLACE FUNCTION ark_state_code(raw text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN cleaned ~ '^[A-Z]{2}$' THEN cleaned
    ${whens}
    ELSE NULL
  END
  FROM (
    SELECT upper(btrim(regexp_replace(replace(COALESCE(raw, ''), '.', ''), '\\s+[0-9]{5}(-[0-9]{4})?\\s*$', ''))) AS cleaned
  ) parsed
$$`;
}

function stateList(region: RegionKey, params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  return states
    .map((state) => {
      params.push(state);
      return `$${params.length}`;
    })
    .join(", ");
}

function addressTail(addressSql: string) {
  return `substring(${addressSql} from ',[[:space:]]*([^,]+)$')`;
}

export function accountStateCodeExpression(regionSql: string, addressSql: string) {
  return `COALESCE(ark_state_code(${regionSql}), ark_state_code(${addressTail(addressSql)}), '')`;
}

export function orderShipStateCodeExpression(shipRegionSql: string) {
  return `COALESCE(ark_state_code(${shipRegionSql}), '')`;
}

/** Fills only a null state_code. Does not touch updated_at or any other column. */
export const accountStateCodeBackfillSql = `UPDATE accounts
SET state_code = ${accountStateCodeExpression("region", "address")}
WHERE state_code IS NULL`;

/** Fills only a null ship_state_code. Does not touch updated_at or any other column. */
export const orderShipStateCodeBackfillSql = `UPDATE orders
SET ship_state_code = ${orderShipStateCodeExpression("ship_region")}
WHERE ship_state_code IS NULL`;

/** Stored company state. Empty string means the code was computed and is not a state. */
export function companyStateSql(account = "a") {
  return `NULLIF(${account}.state_code, '')`;
}

/** Stored ship-to state, then the stored company state. */
export function directLandedStateSql(order = "o", account = "a") {
  return `COALESCE(NULLIF(${order}.ship_state_code, ''), NULLIF(${account}.state_code, ''))`;
}

export function directRegionSql(region: RegionKey, params: unknown[], order = "o", account = "a") {
  const list = stateList(region, params);
  if (!list) return "";
  return `AND ${directLandedStateSql(order, account)} IN (${list})`;
}

/** Shipping-address state only. A blank ship state stays out of the region. */
export function shipStateRegionSql(region: RegionKey, params: unknown[], order = "o") {
  const list = stateList(region, params);
  if (!list) return "";
  return `AND NULLIF(${order}.ship_state_code, '') IN (${list})`;
}

/** KEHE, DSD, and UNFI stores: company state, then the company address. */
export function storeRegionSql(region: RegionKey, params: unknown[], account = "a") {
  const list = stateList(region, params);
  if (!list) return "";
  return `AND ${companyStateSql(account)} IN (${list})`;
}

/** Accounts with no order row. Same company state rule as a store. */
export function companyRegionSql(region: RegionKey, params: unknown[], account = "a") {
  return storeRegionSql(region, params, account);
}

/**
 * Regional Sales Overview.
 * Direct uses the ship-to state. Distributor cards use retailer through orders.
 * Invoices to KEHE, UNFI, and DSD stay out of a region.
 */
export function overviewLandedSql(region: RegionKey, params: unknown[], order = "o", account = "a") {
  const list = stateList(region, params);
  if (!list) return "";
  const warehouse = warehouseAccountSql(region).replace(/^AND\s+/, "");
  return `AND ${order}.source = 'hubspot' AND (
    (${order}.ordering_method = 'Direct' AND ${order}.direction = 'direct' AND ${order}.exclude_from_direct = false AND COALESCE(${order}.revenue, 0) > 0 AND ${directLandedStateSql(order, account)} IN (${list}) AND ${warehouse})
    OR (${order}.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND ${order}.direction = 'through' AND COALESCE(${order}.revenue, 0) <> 0 AND ${companyStateSql(account)} IN (${list}))
  )`;
}
