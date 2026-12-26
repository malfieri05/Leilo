/** Groups shown in the county context table, in order. Everything else is "All other". */
export const RELIGION_GROUPS = [
  { key: "catholic", label: "Catholic", match: /^Catholic Church$/ },
  { key: "nondenominational", label: "Non-denominational", match: /^Non-denominational Christian/ },
  { key: "southernBaptist", label: "Southern Baptist", match: /^Southern Baptist Convention$/ },
  { key: "methodist", label: "United Methodist", match: /^United Methodist Church$/ },
  { key: "latterDay", label: "Latter-day Saints", match: /^Church of Jesus Christ of Latter-day Saints$/ },
  { key: "jewish", label: "Jewish", match: /Judaism/ },
  { key: "muslim", label: "Muslim", match: /^Muslim Estimate$/ },
] as const;

export type ReligionKey = (typeof RELIGION_GROUPS)[number]["key"] | "other" | "total";
/** Percent of the county's people, one decimal. Can pass 100 in total: some people are counted where they worship. */
export type Religion = Record<ReligionKey, number>;

/** From the 2020 U.S. Religion Census "Group by County" sheet, keyed by county FIPS code. */
export function religionShares(rows: Record<string, unknown>[]): Map<string, Religion> {
  const counties = new Map<string, Religion>();
  for (const row of rows) {
    const fips = String(row.FIPS ?? "").padStart(5, "0");
    const name = String(row["Group Name"] ?? "").trim();
    const share = Number(row["Adherents as % of Total Population"]);
    // Rows with no group name are the sheet's own totals.
    if (!/^\d{5}$/.test(fips) || fips === "00000" || !name || !Number.isFinite(share)) continue;
    const county = counties.get(fips) ?? { catholic: 0, nondenominational: 0, southernBaptist: 0, methodist: 0, latterDay: 0, jewish: 0, muslim: 0, other: 0, total: 0 };
    county[RELIGION_GROUPS.find((group) => group.match.test(name))?.key ?? "other"] += share * 100;
    county.total += share * 100;
    counties.set(fips, county);
  }
  for (const county of counties.values()) for (const key of Object.keys(county) as ReligionKey[]) county[key] = Math.round(county[key] * 10) / 10;
  return counties;
}
