/**
 * Writes docs/audits/find-us-*.csv and prints the counts behind docs/audits/find-us-locator.md.
 * Reads only: the Find Us sheet (read-only Google scope), HubSpot companies, and the database in .env.local.
 *
 *   npx tsx --env-file=.env.local -r ./scripts/snapshot/hook.cjs scripts/find-us-audit.mts
 *
 * It takes about a minute and a half, most of it reading companies from HubSpot. Add `--saved` to reuse the last
 * run's input (tmp-findus/input.json).
 */
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";
import { isListedOnLocator, LOCATOR_LISTED_TYPES } from "@/config/store-locator";
import type { DirectoryStatus } from "@/lib/directory/types";
import type { Sql } from "@/lib/db";
import { queryRetailerMap } from "@/lib/retailer-map";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import { hubspotCompanyRecordUrl } from "@/lib/hubspot-record-url";
import { hubspotObjectsUrl } from "@/lib/sources/hubspot-api";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import { compareLocator, nameCloseness, SIMILAR_NAME, type LocatorCompany } from "@/lib/sources/locator/compare";
import { todayIso } from "@/lib/sources/sales-overview-model";

type Props = Record<string, string | null>;
type Account = { id: string; external_id: string; name: string; matched_address: string | null };
type Input = { sheet: string[][]; accounts: Account[]; companies: Record<string, Props>; types: Record<string, DirectoryStatus>; listed: number; unpinned: number; untyped: number };
type Company = LocatorCompany & { type: DirectoryStatus | null; props: Props; objectId: string };

const INPUT = "tmp-findus/input.json";
const TAB = "CURRENT";
/** The sheet's own category words, by HubSpot Industry Type. Anything else is left blank. */
const CATEGORIES: Record<string, string> = {
  "Natural Chain Grocery": "Grocery",
  "Independent Grocery": "Grocery",
  "Conventional Grocery": "Grocery",
  "Liquor Store": "Liquor Store",
  "C-Stores": "C-Store",
  "Smoke/Head Shop": "Smoke/Vape Shop",
  "Kava Bars": "Kava Bar",
  "Alternative Health": "Alternative Health",
  "Non-Alcoholic Bottle Shop": "Non-Alcoholic Bar/Retail",
  "On-Premise": "Bar/Restaurant",
  "Cafe/Coffee Shop": "Cafe",
  "Specialty Retail": "Retail",
  "Health, Wellness, and Fitness": "Health,Wellness and Fitness",
};
const NOT_A_STORE = new Set(["Manufacturer", "Sub-Distributor", "Distributor", "Online Retailer", "Partner", "Supplement"]);

async function readInput(): Promise<Input> {
  if (process.argv.includes("--saved")) return JSON.parse(fs.readFileSync(INPUT, "utf8")) as Input;
  const sql = neon(process.env.DATABASE_URL!) as unknown as Sql;
  // Queried directly: the page loaders bring the database tables up to date first, which is a write.
  const [organization] = await sql`SELECT id::text FROM organizations WHERE name = 'Leilo' LIMIT 1`;
  const [sheet, map, accounts] = await Promise.all([
    readSheet(),
    queryRetailerMap(sql, String(organization.id), todayIso()),
    sql`SELECT a.id::text, a.external_id, a.name, g.matched_address FROM accounts a
        LEFT JOIN location_geocodes g ON g.organization_id = a.organization_id AND g.account_id = a.id AND g.status = 'matched'
        WHERE a.source = 'hubspot'` as unknown as Promise<Account[]>,
  ]);
  const listed = map.doors.filter((door) => isListedOnLocator(door.customerType));
  const input: Input = {
    sheet,
    accounts,
    companies: await readCompanies(accounts.map((account) => account.external_id)),
    types: Object.fromEntries(map.doors.map((door) => [door.id, door.customerType!])),
    listed: listed.length,
    unpinned: listed.filter((door) => !Number.isFinite(door.lat)).length,
    untyped: map.untyped,
  };
  fs.mkdirSync("tmp-findus", { recursive: true });
  fs.writeFileSync(INPUT, JSON.stringify(input));
  return input;
}

async function readSheet() {
  const token = await googleAccessToken(readServiceAccount(), [GOOGLE_SCOPE.sheets]);
  const id = process.env.GOOGLE_SHEET_LOCATOR_ID!.trim();
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${TAB}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`The sheet could not be read (${response.status}).`);
  return ((await response.json()) as { values: string[][] }).values;
}

async function readCompanies(ids: string[]) {
  const properties = ["name", "address", "address2", "city", "state", "zip", "country", "phone", "website", "domain", "type", "industry_type"];
  const groups: string[][] = [];
  for (let start = 0; start < ids.length; start += 100) groups.push(ids.slice(start, start + 100));
  const out: Record<string, Props> = {};
  let next = 0;
  const reader = async () => {
    while (next < groups.length) {
      const inputs = groups[next++].map((id) => ({ id }));
      for (let attempt = 0; ; attempt++) {
        const response = await fetch(hubspotObjectsUrl("companies", "/batch/read"), {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.HUBSPOT_ACCESS_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ properties, inputs }),
        });
        if (response.ok) {
          for (const row of ((await response.json()) as { results: { id: string; properties: Props }[] }).results) out[row.id] = row.properties;
          break;
        }
        if (attempt === 5) throw new Error(`HubSpot companies could not be read (${response.status}).`);
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
      }
    }
  };
  await Promise.all([reader(), reader(), reader()]);
  return out;
}

const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
function fullAddress(props: Props) {
  const street = [clean(props.address), clean(props.address2)].filter(Boolean).join(", ");
  const place = [normalizeStateCode(props.state) ?? clean(props.state), /\d/.test(props.zip ?? "") ? clean(props.zip) : ""].filter(Boolean).join(" ");
  return [street, clean(props.city), place].filter(Boolean).join(", ");
}
const csv = (rows: string[][]) => rows.map((row) => row.map((cell) => (/[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\r\n") + "\r\n";
function tally(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value, count]) => `${value}: ${count}`).join(" | ");
}

async function main() {
  const input = await readInput();
  const [header, ...rows] = input.sheet;
  const at = (name: string) => header.indexOf(name);
  const [ID, TITLE, ADDRESS, WEBSITE, CATEGORY, PRIORITY] = ["id", "Title", "Address", "Website", "Categories", "Priority"].map(at);
  const cells = (index: number) => header.map((_, column) => rows[index][column] ?? "");

  const companies: Company[] = input.accounts.flatMap((account) => {
    const props = input.companies[account.external_id];
    // Deleted or merged in HubSpot since the last sync, unless the map still shows it.
    if (!props && !input.types[account.id]) return [];
    const type = input.types[account.id] ?? null;
    return [{
      id: account.id, objectId: account.external_id, props: props ?? {}, type, listed: isListedOnLocator(type),
      name: clean(props?.name ?? account.name), street: clean(props?.address), city: clean(props?.city), state: clean(props?.state), zip: clean(props?.zip),
      geocoded: account.matched_address,
    }];
  });
  const result = compareLocator(rows.map((row, index) => ({ index, title: row[TITLE] ?? "", address: row[ADDRESS] ?? "" })), companies);

  // CHANGE: a listed store whose name or address is really different, not just written another way.
  const kept = result.matches.filter((match) => match.company.listed).map((match) => {
    const address = fullAddress(match.company.props);
    return { ...match, address, newAddress: match.addressDiffers && Boolean(match.company.street), otherStore: nameCloseness(match.row.title, match.company.name) < SIMILAR_NAME };
  });
  const changed = kept.filter((match) => match.nameDiffers || match.newAddress);
  const adds = result.unmatchedCompanies.filter((company) => company.listed)
    .sort((a, b) => (normalizeStateCode(a.state) ?? "ZZ").localeCompare(normalizeStateCode(b.state) ?? "ZZ") || a.city.localeCompare(b.city) || a.name.localeCompare(b.name));

  const removes = [
    ...result.matches.filter((match) => !match.company.listed).map(({ row, company }) => ({
      row, company, reason: company.type === "past" ? "Past customer" : `No customer type (${company.type ? company.type : "no paid order in ARK"}), HubSpot Type: ${company.props.type || "blank"}`,
    })),
    ...result.duplicates.map(({ row, company }) => ({ row, company, reason: "Second row for the same store" })),
    ...result.unmatchedRows.map((row) => ({ row, company: null, reason: "Not found in HubSpot" })),
  ].sort((a, b) => a.row.index - b.row.index);

  const newRow = (company: Company) => {
    const out = header.map(() => "");
    out[TITLE] = company.name;
    out[ADDRESS] = fullAddress(company.props);
    out[WEBSITE] = clean(company.props.website || company.props.domain);
    out[CATEGORY] = CATEGORIES[company.props.industry_type ?? ""] ?? "";
    out[PRIORITY] = "FALSE";
    return out;
  };
  const proposed = [
    ...kept.map((match) => {
      const out = cells(match.row.index);
      if (match.nameDiffers) out[TITLE] = match.company.name;
      if (match.newAddress) out[ADDRESS] = match.address;
      return out;
    }),
    ...adds.map(newRow),
  ];

  const link = (company: Company | null) => hubspotCompanyRecordUrl(company?.objectId) ?? "";
  const sheetRow = (index: number) => String(index + 2);
  const note = (company: Company) => [
    company.street ? "" : "no street in HubSpot",
    NOT_A_STORE.has(company.props.industry_type ?? "") ? `may not be a store (${company.props.industry_type})` : "",
    company.props.country && !/^(united states|usa?)$/i.test(company.props.country) ? `country is ${company.props.country}` : "",
  ].filter(Boolean).join("; ");
  const changes = [
    ["Action", "Sheet row", "Sheet id", "Sheet title", "Sheet address", "New title", "New address", "Customer type", "Industry type", "Reason", "HubSpot company"],
    ...adds.map((company) => ["ADD", "", "", "", "", company.name, fullAddress(company.props), company.type ?? "", company.props.industry_type ?? "", note(company), link(company)]),
    ...removes.map(({ row, company, reason }) => ["REMOVE", sheetRow(row.index), rows[row.index][ID] ?? "", clean(row.title), clean(row.address), "", "", company?.type ?? "", company?.props.industry_type ?? "", reason, link(company)]),
    ...changed.map((match) => ["CHANGE", sheetRow(match.row.index), rows[match.row.index][ID] ?? "", clean(match.row.title), clean(match.row.address),
      match.nameDiffers ? match.company.name : "", match.newAddress ? match.address : "", match.company.type ?? "", match.company.props.industry_type ?? "",
      [match.nameDiffers ? "name" : "", match.newAddress ? "address" : ""].filter(Boolean).join(" and ") + (match.otherStore ? " (very different name: check by hand)" : ""), link(match.company)]),
  ];
  fs.writeFileSync("docs/audits/find-us-proposed.csv", csv([header, ...proposed]));
  fs.writeFileSync("docs/audits/find-us-changes.csv", csv(changes));

  const out = (label: string, value: unknown) => console.log(`${label}: ${value}`);
  out("listed types", LOCATOR_LISTED_TYPES.join(", "));
  out("map listed / no pin / no type", [input.listed, input.unpinned, input.untyped].join(" / "));
  out("map types", tally(Object.values(input.types)));
  out("sheet rows", rows.length);
  out("kept", `${kept.length} (${tally(kept.map((match) => match.by))}), no real change ${kept.length - changed.length}`);
  out("CHANGE", `${changed.length}: name only ${changed.filter((m) => m.nameDiffers && !m.newAddress).length}, address only ${changed.filter((m) => !m.nameDiffers && m.newAddress).length}, both ${changed.filter((m) => m.nameDiffers && m.newAddress).length}, very different name ${changed.filter((m) => m.otherStore).length}`);
  out("ADD", adds.length);
  out("ADD by type", tally(adds.map((company) => company.type ?? "")));
  out("ADD by industry", tally(adds.map((company) => company.props.industry_type || "blank")));
  out("ADD notes", tally(adds.map((company) => note(company) || "ok")));
  out("ADD with website / phone", [adds.filter((c) => c.props.website || c.props.domain).length, adds.filter((c) => c.props.phone).length].join(" / "));
  out("REMOVE", removes.length);
  out("REMOVE reasons", tally(removes.map((item) => item.reason)));
  out("proposed", `${proposed.length}, no street ${proposed.filter((row) => !/\d/.test(row[ADDRESS].split(",")[0])).length}`);
  const addressOf = new Map<string, string[]>();
  for (const row of proposed) if (/^\d/.test(row[ADDRESS])) addressOf.set(row[ADDRESS].toLowerCase(), [...(addressOf.get(row[ADDRESS].toLowerCase()) ?? []), row[TITLE]]);
  out("same address twice", [...addressOf].filter(([, names]) => names.length > 1).length);
  const missing = removes.filter((item) => item.reason === "Not found in HubSpot").map((item) => clean(item.row.title).replace(/\s*[(#–-].*$/, ""));
  out("not found, names on 3+ rows", tally(missing).split(" | ").filter((part) => Number(part.split(": ").at(-1)) >= 3).join(" | "));
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
