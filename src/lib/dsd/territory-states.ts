/** US state codes and names for parsing HubSpot Distributor Territory prose. */
export const STATE_NAME_TO_CODE: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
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
  "district of columbia": "DC",
};

const STATE_CODES = new Set(Object.values(STATE_NAME_TO_CODE));

export function normalizeStateCode(value: string | null | undefined) {
  if (!value) return null;
  const trimmed = value.trim().toUpperCase();
  if (STATE_CODES.has(trimmed)) return trimmed;
  const fromName = STATE_NAME_TO_CODE[value.trim().toLowerCase()];
  return fromName ?? null;
}

/** Best-effort states from Distributor Territory text and account state. */
export function statesFromTerritory(territory: string | null | undefined, homeRegion: string | null | undefined) {
  const found = new Set<string>();
  const text = (territory ?? "").trim();
  if (text) {
    for (const match of text.matchAll(/(?:^|[\s,;(])([A-Z]{2})(?:\s*:|,|\s)/g)) {
      const code = match[1];
      if (STATE_CODES.has(code)) found.add(code);
    }
    for (const [name, code] of Object.entries(STATE_NAME_TO_CODE)) {
      const pattern = new RegExp(`\\b${name.replace(/\s+/g, "\\s+")}\\b`, "i");
      if (pattern.test(text)) found.add(code);
    }
    if (/\bnationwide\b/i.test(text) || /\ball\s+50\b/i.test(text)) {
      for (const code of STATE_CODES) found.add(code);
    }
  }
  const home = normalizeStateCode(homeRegion);
  if (home) found.add(home);
  return [...found].sort();
}

export function stateNameFromCode(code: string) {
  const entry = Object.entries(STATE_NAME_TO_CODE).find(([, abbrev]) => abbrev === code);
  return entry ? titleCase(entry[0]) : code;
}

function titleCase(value: string) {
  return value.replace(/\b\w/g, (char) => char.toUpperCase());
}