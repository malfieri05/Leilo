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

const STATE_FIPS: Record<string, string> = {
  "01": "AL",
  "02": "AK",
  "04": "AZ",
  "05": "AR",
  "06": "CA",
  "08": "CO",
  "09": "CT",
  "10": "DE",
  "11": "DC",
  "12": "FL",
  "13": "GA",
  "15": "HI",
  "16": "ID",
  "17": "IL",
  "18": "IN",
  "19": "IA",
  "20": "KS",
  "21": "KY",
  "22": "LA",
  "23": "ME",
  "24": "MD",
  "25": "MA",
  "26": "MI",
  "27": "MN",
  "28": "MS",
  "29": "MO",
  "30": "MT",
  "31": "NE",
  "32": "NV",
  "33": "NH",
  "34": "NJ",
  "35": "NM",
  "36": "NY",
  "37": "NC",
  "38": "ND",
  "39": "OH",
  "40": "OK",
  "41": "OR",
  "42": "PA",
  "44": "RI",
  "45": "SC",
  "46": "SD",
  "47": "TN",
  "48": "TX",
  "49": "UT",
  "50": "VT",
  "51": "VA",
  "53": "WA",
  "54": "WV",
  "55": "WI",
  "56": "WY",
};

export type ParsedCounty = { state: string; name: string };

export type ParsedMetro = { place: string; hint: string };

export type ParsedTerritory = {
  /** Whole states to shade. A named county does not add its state. */
  states: string[];
  counties: ParsedCounty[];
  /** Place inside "Greater {place} Area" or "Great {place} Area". */
  metros: ParsedMetro[];
};

/** Uppercase state codes only, so the word "in" is not Indiana. */
function statesInClause(sentence: string): string[] {
  const found = new Set<string>();
  for (const match of sentence.matchAll(/\b([A-Z]{2})\b/g)) {
    if (STATE_CODES.has(match[1])) found.add(match[1]);
  }
  for (const [name, code] of Object.entries(STATE_NAME_TO_CODE)) {
    if (new RegExp(`\\b${name.replace(/\s+/g, "\\s+")}\\b`, "i").test(sentence)) found.add(code);
  }
  return [...found];
}

function cleanCountyName(part: string) {
  return part
    .replace(/^(?:southern|northern|eastern|western|north|south|east|west|central)\s+/i, "")
    .replace(/\b(?:counties|county|parishes|parish)\b/gi, "")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitCountyList(body: string) {
  const names: string[] = [];
  for (const piece of body.split("(")[0].split(",")) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const and = trimmed.match(/^(.*?)\s+and\s+(.*)$/i);
    const parts =
      and &&
      (/\b(?:southern|northern|eastern|western|north|south|east|west)\b/i.test(and[2]) ||
        (and[1].trim().split(/\s+/).length === 1 && and[2].trim().split(/\s+/).length > 1))
        ? [and[1], and[2]]
        : [trimmed];
    for (const part of parts) {
      const name = cleanCountyName(part);
      if (name.length > 1 && !STATE_CODES.has(name.toUpperCase())) names.push(name);
    }
  }
  return names;
}

/** New York City boroughs are counties under other names (Manhattan is New York County, Brooklyn is Kings County). */
const NYC_BOROUGH_COUNTIES: [RegExp, string][] = [
  [/\bmanhattan\b/i, "New York"],
  [/\bbrooklyn\b/i, "Kings"],
  [/\bqueens\b/i, "Queens"],
  [/\b(?:the\s+)?bronx\b/i, "Bronx"],
  [/\bstaten\s+island\b/i, "Richmond"],
];

function boroughCounties(sentence: string) {
  return NYC_BOROUGH_COUNTIES.filter(([pattern]) => pattern.test(sentence)).map(([, county]) => county);
}

function countyNamesIn(sentence: string) {
  const labeled = sentence.match(/\bcounties\s*:\s*(.+)$/i);
  if (labeled) return splitCountyList(labeled[1]);
  const paired = [...sentence.matchAll(/\b([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*)\s+and\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*)\s+Counties\b/g)];
  if (paired.length) return paired.flatMap((match) => [match[1], match[2]]);
  return [...sentence.matchAll(/\b([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*)\s+County\b/g)].map((match) => match[1]);
}

function metroFrom(raw: string): ParsedMetro {
  const trimmed = raw.replace(/^(?:the|a)\s+/i, "").trim();
  const stateCode = [...trimmed.matchAll(/\b([A-Z]{2})\b/g)].find((match) => STATE_CODES.has(match[1]))?.[1];
  const stateName = Object.keys(STATE_NAME_TO_CODE)
    .sort((a, b) => b.length - a.length)
    .find((name) => new RegExp(`\\b${name.replace(/\s+/g, "\\s+")}\\b`, "i").test(trimmed));
  const state = stateCode && STATE_CODES.has(stateCode) ? stateCode : stateName ? STATE_NAME_TO_CODE[stateName] : "";
  const place = trimmed
    .split("/")[0]
    .replace(/,?\s+[A-Z]{2}\b/g, "")
    .replace(stateName ? new RegExp(`,?\\s+${stateName.replace(/\s+/g, "\\s+")}\\b`, "i") : /$^/, "")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { place, hint: [place, state].filter(Boolean).join(", ") };
}

function bareStateSentence(sentence: string) {
  let rest = sentence;
  for (const name of Object.keys(STATE_NAME_TO_CODE).sort((a, b) => b.length - a.length)) {
    rest = rest.replace(new RegExp(`\\b${name.replace(/\s+/g, "\\s+")}\\b`, "ig"), " ");
  }
  rest = rest.replace(/\b[A-Z]{2}\b/g, " ");
  return rest.replace(/[^a-z]+/gi, " ").trim().length === 0;
}

/**
 * Distributor Territory as map coverage. Statewide, or "all counties" for a
 * state, shades that state. Named counties shade those counties only. A
 * "Greater {place} Area" phrase is a metro, not a state.
 */
export function parseDistributorTerritory(territory: string | null | undefined): ParsedTerritory {
  const text = (territory ?? "").trim();
  const states = new Set<string>();
  const counties: ParsedCounty[] = [];
  const metros: ParsedMetro[] = [];
  if (!text) return { states: [], counties, metros };

  for (const match of text.matchAll(/\bgreat(?:er)?\s+(.+?)\s+area\b/gi)) {
    const metro = metroFrom(match[1]);
    if (metro.place) metros.push(metro);
  }

  if (/\bnationwide\b/i.test(text) || /\ball\s+50\b/i.test(text)) {
    return { states: [...STATE_CODES].sort(), counties: [], metros };
  }

  for (const sentence of text.split(/[.;\n]+/)) {
    if (/\bgreat(?:er)?\s+.+\s+area\b/i.test(sentence)) continue;
    const mentioned = statesInClause(sentence);
    if (!mentioned.length && !/\ball\s+hawaiian\b/i.test(sentence)) continue;
    const statewide =
      /\bstatewide\b/i.test(sentence) ||
      /\ball\s+counties\b/i.test(sentence) ||
      /\ball\s+hawaiian\b/i.test(sentence) ||
      /\bstate of\b/i.test(sentence) ||
      /\ball of\b/i.test(sentence);
    if (statewide || bareStateSentence(sentence)) {
      const codes = mentioned.length ? mentioned : /\ball\s+hawaiian\b/i.test(sentence) ? ["HI"] : [];
      for (const code of codes) states.add(code);
      continue;
    }
    // NYC boroughs map to their counties; any counties named in the same sentence are kept too.
    const boroughs = mentioned.includes("NY") ? boroughCounties(sentence) : [];
    const state = boroughs.length ? "NY" : mentioned[0];
    const seen = new Set<string>();
    for (const name of [...boroughs, ...countyNamesIn(sentence)]) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      counties.push({ state, name });
    }
  }

  return { states: [...states].sort(), counties, metros };
}

export function stateFromFips(fips: string | null | undefined) {
  if (!fips) return null;
  return STATE_FIPS[fips.padStart(2, "0").slice(0, 2)] ?? null;
}

export function countyMatchKey(state: string, name: string) {
  return `${state}|${name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim()}`;
}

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