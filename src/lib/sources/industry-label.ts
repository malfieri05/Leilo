/** Collapse HubSpot Industry Type variants for share-of-revenue views. */
export function normalizeIndustryType(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Needs a type";
  const key = trimmed.toLowerCase();
  const aliases: Record<string, string> = {
    "independent grocery": "Independent Grocery",
    "independent grocer": "Independent Grocery",
    "indie grocery": "Independent Grocery",
    "natural grocery": "Natural Grocery",
    "natural foods": "Natural Grocery",
    "health food": "Natural Grocery",
    "c-store": "C-Store",
    "c store": "C-Store",
    "convenience": "C-Store",
    "smoke shop": "Smoke / Head Shop",
    "head shop": "Smoke / Head Shop",
    "liquor store": "Liquor Store",
    "wine and spirits": "Liquor Store",
    "on premise": "On-Premise",
    "on-premise": "On-Premise",
    "on-prem": "On-Premise",
  };
  return aliases[key] ?? titleCase(trimmed);
}

function titleCase(value: string) {
  return value.replace(/\b([a-z])/g, (match) => match.toUpperCase());
}