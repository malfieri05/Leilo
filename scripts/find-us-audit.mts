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
import { isListedOnLocator, LOCATOR_KEPT_HUBSPOT_TYPES, LOCATOR_LISTED_TYPES } from "@/config/store-locator";
import type { DirectoryStatus } from "@/lib/directory/types";
import type { Sql } from "@/lib/db";
import { queryRetailerMap } from "@/lib/retailer-map";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import { hubspotCompanyRecordUrl } from "@/lib/hubspot-record-url";
import { hubspotObjectsUrl } from "@/lib/sources/hubspot-api";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import { compareLocator, looksLikeLegalName, nameCloseness, possibleMatches, SIMILAR_NAME, unlistedAction, type LocatorCompany } from "@/lib/sources/locator/compare";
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
/** A street, a city and a ZIP. An address with less never replaces the one on the sheet. */
const isComplete = (company: LocatorCompany) => Boolean(company.street && company.city && /\d/.test(company.zip));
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

  // CHANGE: a listed store whose address is really different, not just written another way. The sheet's name stays.
  const kept = result.matches.filter((match) => match.company.listed).map((match) => {
    const address = fullAddress(match.company.props);
    return { ...match, address, newAddress: match.addressDiffers && isComplete(match.company), otherStore: nameCloseness(match.row.title, match.company.name) < SIMILAR_NAME };
  });
  const changed = kept.filter((match) => match.newAddress);
  const missingCompanies = result.unmatchedCompanies.filter((company) => company.listed);
  // Not added until someone looks: the row stays, so adding the company too could list the store twice.
  const maybe = possibleMatches(result.unmatchedRows, missingCompanies);
  const held = new Set([...maybe.values()].map((company) => company.id));
  const adds = missingCompanies.filter((company) => !held.has(company.id))
    .sort((a, b) => (normalizeStateCode(a.state) ?? "ZZ").localeCompare(normalizeStateCode(b.state) ?? "ZZ") || a.city.localeCompare(b.city) || a.name.localeCompare(b.name));

  // Only a row matched to a HubSpot company of a type that is not listed is removed. The rest is for a person to check.
  const unlisted = result.matches.filter((match) => !match.company.listed);
  const actionOf = (match: (typeof unlisted)[number]) =>
    unlistedAction(match, {
      customer: !match.company.type && LOCATOR_KEPT_HUBSPOT_TYPES.includes(match.company.props.type ?? ""),
      untyped: !match.company.type && !match.company.props.type?.trim(),
    });
  const customers = unlisted.filter((match) => actionOf(match) === "keep");
  const differentStore = unlisted.filter((match) => actionOf(match) === "different store");
  const noType = unlisted.filter((match) => actionOf(match) === "no type");
  const byRow = (a: { row: { index: number } }, b: { row: { index: number } }) => a.row.index - b.row.index;
  const removes = unlisted.filter((match) => actionOf(match) === "remove").map(({ row, company }) => ({
      row, company, reason: company.type === "past" ? "Past customer" : `No customer type (${company.type ? company.type : "no recent retailer order in ARK"}), HubSpot Type: ${company.props.type || "blank"}`,
    })).sort(byRow);
  const reviews: { row: (typeof removes)[number]["row"]; company: Company | null; reason: string }[] = [
    ...result.duplicates.map(({ row, company }) => ({ row, company, reason: "Second row for the same store – review" })),
    ...result.unmatchedRows.map((row) => ({
      row, company: maybe.get(row.index) ?? null,
      reason: maybe.has(row.index) ? `May be ${maybe.get(row.index)!.name} (${fullAddress(maybe.get(row.index)!.props)}), which is not added until someone checks – review` : "Not in HubSpot – review",
    })),
    ...differentStore.map(({ row, company }) => ({ row, company, reason: `Same address, different name in HubSpot (${company.name}, ${company.type === "past" ? "past customer" : `HubSpot Type: ${company.props.type || "blank"}`}), may be another store – review` })),
    ...noType.map(({ row, company }) => ({ row, company, reason: "HubSpot Type is blank and no recent retailer order in ARK – review" })),
    ...kept.filter((match) => match.otherStore).map(({ row, company }) => ({ row, company, reason: `Same address, very different name in HubSpot (${company.name}) – review` })),
  ].sort(byRow);
  const stays = [
    ...kept.map((match) => ({ row: match.row, address: match.newAddress ? match.address : null })),
    ...[...customers, ...differentStore, ...noType, ...result.duplicates, ...result.unmatchedRows.map((row) => ({ row }))].map(({ row }) => ({ row, address: null })),
  ].sort(byRow);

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
    ...stays.map(({ row, address }) => {
      const out = cells(row.index);
      if (address) out[ADDRESS] = address;
      return out;
    }),
    ...adds.map(newRow),
  ];

  const link = (company: Company | null) => hubspotCompanyRecordUrl(company?.objectId) ?? "";
  const sheetRow = (index: number) => String(index + 2);
  const note = (company: Company) => [
    company.street ? "" : "no street in HubSpot",
    company.street && !isComplete(company) ? "city or ZIP missing in HubSpot" : "",
    /deliver|\bopen\b|please|closed|\bcall\b|\d\s?[ap]m\b/i.test(`${company.props.address ?? ""} ${company.props.address2 ?? ""}`) ? "address has a delivery note" : "",
    NOT_A_STORE.has(company.props.industry_type ?? "") ? `may not be a store (${company.props.industry_type})` : "",
    company.props.country && !/^(united states|usa?)$/i.test(company.props.country) ? `country is ${company.props.country}` : "",
  ].filter(Boolean).join("; ");
  const changes = [
    ["Action", "Sheet row", "Sheet id", "Sheet title", "Sheet address", "New title", "New address", "Customer type", "Industry type", "Reason", "HubSpot company"],
    ...adds.map((company) => ["ADD", "", "", "", "", company.name, fullAddress(company.props), company.type ?? "", company.props.industry_type ?? "", note(company), link(company)]),
    ...removes.map(({ row, company, reason }) => ["REMOVE", sheetRow(row.index), rows[row.index][ID] ?? "", clean(row.title), clean(row.address), "", "", company?.type ?? "", company?.props.industry_type ?? "", reason, link(company)]),
    ...reviews.map(({ row, company, reason }) => ["REVIEW", sheetRow(row.index), rows[row.index][ID] ?? "", clean(row.title), clean(row.address), "", "", company?.type ?? "", company?.props.industry_type ?? "", reason, link(company)]),
    ...customers.map(({ row, company }) => ["KEEP", sheetRow(row.index), rows[row.index][ID] ?? "", clean(row.title), clean(row.address), "", "", "", company.props.industry_type ?? "", `Customer in HubSpot (${company.props.type}), no recent retailer order in ARK`, link(company)]),
    ...changed.map((match) => ["CHANGE", sheetRow(match.row.index), rows[match.row.index][ID] ?? "", clean(match.row.title), clean(match.row.address),
      "", match.address, match.company.type ?? "", match.company.props.industry_type ?? "",
      "address", link(match.company)]),
  ];
  fs.writeFileSync("docs/audits/find-us-proposed.csv", csv([header, ...proposed]));
  fs.writeFileSync("docs/audits/find-us-changes.csv", csv(changes));
  const newIds = new Set(adds.map((company) => company.id));
  const legal = companies.filter((company) => company.listed && looksLikeLegalName(company.name)).sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync("docs/audits/find-us-legal-names.csv", csv([
    ["HubSpot name", "Address", "Customer type", "Name shows on Find Us", "HubSpot company"],
    ...legal.map((company) => [company.name, fullAddress(company.props), company.type ?? "", newIds.has(company.id) ? "Yes, new row" : "No, the sheet's name is used", link(company)]),
  ]));

  const out = (label: string, value: unknown) => console.log(`${label}: ${value}`);
  out("listed types", LOCATOR_LISTED_TYPES.join(", "));
  out("map listed / no pin / no type", [input.listed, input.unpinned, input.untyped].join(" / "));
  out("map types", tally(Object.values(input.types)));
  out("sheet rows", rows.length);
  out("kept", `${kept.length} (${tally(kept.map((match) => match.by))}), no real change ${kept.length - changed.length}`);
  out("CHANGE (address)", changed.length);
  out("names that differ, sheet's kept", kept.filter((match) => match.nameDiffers).length);
  out("KEEP, customer in HubSpot without a paid order", `${customers.length} (${tally(customers.map((match) => match.company.props.type ?? ""))}): ${customers.map((match) => clean(match.row.title)).join("; ")}`);
  out("REVIEW", `${reviews.length} (${tally(reviews.map((item) => item.reason.replace(/^May be .* which/, "May be a store which").replace(/ \(.*\)/, "")))})`);
  out("legal names", `${legal.length}, on new rows ${legal.filter((company) => newIds.has(company.id)).length}`);
  out("held back from ADD", held.size);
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
  const missing = reviews.filter((item) => !item.company).map((item) => clean(item.row.title).replace(/\s*[(#–-].*$/, ""));
  out("not found, names on 3+ rows", tally(missing).split(" | ").filter((part) => Number(part.split(": ").at(-1)) >= 3).join(" | "));
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
