/**
 * Loads the store data behind Find New Leads (Lead Gen page) from free public downloads. By hand only: no schedule.
 *
 *   npm run leads:refresh -- --release 2026-12-16.0 [--work <folder>] [--yes --host <start of the database host>] [--force]
 *
 * --host must name the database to write to, and --force allows a load much smaller than the last one.
 * Without --yes it stops after building and says which database it would write to. Files already in the work folder are
 * not downloaded again. Writes only the lead_* tables of the database in .env.local. See docs/lead-finder.md.
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { neon } from "@neondatabase/serverless";
import * as XLSX from "xlsx";
import { LICENSE_STATES, OPEN_CONFIDENCE } from "@/config/lead-finder";
import { STATE_NAME_TO_CODE, stateFromFips } from "@/lib/dsd/territory-states";
import { isChain, kindsMask, landmarkOf, leadTypesOf, siteOf, type Landmark } from "@/lib/lead-finder/classify";
import { refreshLicenses } from "@/lib/lead-finder/licenses";
import { cellOf, milesBetween, PointGrid, zip5 } from "@/lib/lead-finder/match";
import { leadFinderSchemaStatements } from "@/lib/lead-finder/schema";
import { religionShares } from "@/lib/lead-finder/religion";

const args = process.argv.slice(2);
const option = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const release = option("--release");
if (!release || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) {
  console.error("Usage: npm run leads:refresh -- --release <Overture release, such as 2026-12-16.0> [--work <folder>] [--yes --host <database host>]");
  console.error("Releases: https://docs.overturemaps.org/release/latest/");
  process.exit(1);
}
const work = resolve(option("--work") ?? "tmp-leads");
const file = (...parts: string[]) => join(work, ...parts).replace(/\\/g, "/");
for (const folder of ["census", "jobs"]) mkdirSync(join(work, folder), { recursive: true });
const started = Date.now();
const say = (text: string) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${text}`);

/* ---------- Downloads ---------- */

function download(url: string, to: string) {
  if (existsSync(to) && statSync(to).size > 0) return true;
  try {
    execFileSync("curl", ["-sfL", "--retry", "2", "-m", "900", "-o", `${to}.part`, url]);
  } catch {
    return false;
  }
  renameSync(`${to}.part`, to);
  return true;
}
const must = (url: string, to: string) => {
  if (!download(url, to)) throw new Error(`Could not download ${url}`);
};

const ACS_YEAR = 2024;
const ACS = `https://www2.census.gov/programs-surveys/acs/summary_file/${ACS_YEAR}/table-based-SF/data/5YRData`;
for (const table of ["b01001", "b01003", "b12001", "b19013"]) must(`${ACS}/acsdt5y${ACS_YEAR}-${table}.dat`, file("census", `${table}.dat`));
for (const shape of ["bg", "tract"]) {
  const zip = file("census", `${shape}.zip`);
  must(`https://www2.census.gov/geo/tiger/GENZ${ACS_YEAR}/shp/cb_${ACS_YEAR}_us_${shape}_500k.zip`, zip);
}
must("https://www.usreligioncensus.org/sites/default/files/2023-06/2020_USRC_Group_Detail.xlsx", file("religion.xlsx"));
const states = [...new Set(Object.values(STATE_NAME_TO_CODE))].map((code) => code.toLowerCase());
const olderJobs: string[] = [];
for (const state of states) {
  const base = `https://lehd.ces.census.gov/data/lodes/LODES8/${state}`;
  // A few states publish late, so take the newest year there is.
  const year = [2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016].find((y) =>
    existsSync(file("jobs", `${state}_${y}.gz`)) || (y <= 2023 && download(`${base}/wac/${state}_wac_S000_JT00_${y}.csv.gz`, file("jobs", `${state}_${y}.gz`))));
  if (!year) throw new Error(`No jobs file for ${state}`);
  if (year !== 2023) olderJobs.push(`${state.toUpperCase()} ${year}`);
  must(`${base}/${state}_xwalk.csv.gz`, file("jobs", `${state}_x.gz`));
}
say(`Files ready in ${work}`);

/* ---------- Store listings ---------- */

const { DuckDBInstance } = createRequire(import.meta.url)("@duckdb/node-api");
const db = await (await DuckDBInstance.create(":memory:")).connect();
await db.run("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2'; SET memory_limit='6GB'; SET threads=6;");
const rows = async <T,>(text: string) => (await db.runAndReadAll(text)).getRowObjectsJson() as T[];

const CATEGORIES =
  "convenience_store gas_station fueling_station truck_stop liquor_store beer_wine_spirits_store tobacco_shop smoke_and_vape_store hookah_bar " +
  "health_food_store health_market specialty_foods_store vitamin_and_supplement_store herb_and_spice_store cannabis_dispensary coffee_shop cafe " +
  "tea_room bubble_tea_shop smoothie_juice_bar bar pub sports_bar cocktail_bar lounge wine_bar beer_bar beer_garden dive_bar gastropub irish_pub " +
  "tiki_bar gay_bar gym boxing_gym yoga_studio";
const places = file(`places-${release}.parquet`);
if (!existsSync(places)) {
  await db.run(`COPY (SELECT id, names.primary AS name, taxonomy.primary AS cat, confidence AS conf, operating_status AS os,
      (bbox.xmin + bbox.xmax) / 2 AS lng, (bbox.ymin + bbox.ymax) / 2 AS lat, addresses[1].freeform AS street, addresses[1].locality AS city,
      addresses[1].postcode AS zip, phones[1] AS phone, websites[1] AS web, brand.names.primary AS brand
    FROM read_parquet('s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*', hive_partitioning=1)
    WHERE addresses[1].country = 'US' AND bbox.xmin BETWEEN -180 AND -60 AND operating_status IS DISTINCT FROM 'permanently_closed' AND confidence >= 0.5
      AND (taxonomy.primary IN (${CATEGORIES.split(" ").map((name) => `'${name}'`).join(",")})
        OR regexp_matches(coalesce(taxonomy.primary, ''), 'grocery|supermarket|kava') OR names.primary ILIKE '%kava%'))
    TO '${places}.part' (FORMAT parquet)`);
  renameSync(`${places}.part`, places);
}
type Raw = { id: string; name: string | null; cat: string | null; conf: number; os: string | null; lng: number; lat: number; street: string | null; city: string | null; zip: string | null; phone: string | null; web: string | null; brand: string | null };
const raw = await rows<Raw>(`SELECT * FROM '${places}' ORDER BY id`);
say(`${raw.length.toLocaleString()} listings downloaded`);

const alike = new Map<string, number>();
const count = (key: string | null) => key && alike.set(key, (alike.get(key) ?? 0) + 1);
for (const row of raw) {
  const site = siteOf(row.web);
  count(site && `site ${site}`);
  count(row.brand && `brand ${row.brand}`);
}

/* ---------- Area facts ---------- */

type Area = { id: string; block: string; county: string; income: number | null; density: number | null; married: number | null; single: number | null; a21: number | null; a35: number | null; a45: number | null; a65: number | null };
const age = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((n) => [n, n + 24]).map((n) => `a.B01001_E${String(n).padStart(3, "0")}::DOUBLE`).join("+");
const table = (name: string) => `read_csv('${file("census", `${name}.dat`)}', delim='|', header=true, all_varchar=true)`;
const shape = (name: string) => `ST_Read('/vsizip/${file("census", `${name}.zip`)}/cb_${ACS_YEAR}_us_${name}_500k.shp')`;
await db.run(`CREATE TABLE acs AS SELECT substr(i.GEO_ID, 10) AS g, nullif(greatest(i.B19013_E001::DOUBLE, -1), -1) AS income, p.B01003_E001::DOUBLE AS people,
    (${age(9, 12)}) / nullif(a.B01001_E001::DOUBLE, 0) AS a21, (${age(13, 14)}) / nullif(a.B01001_E001::DOUBLE, 0) AS a35,
    (${age(15, 19)}) / nullif(a.B01001_E001::DOUBLE, 0) AS a45, (${age(20, 25)}) / nullif(a.B01001_E001::DOUBLE, 0) AS a65,
    (m.B12001_E004::DOUBLE + m.B12001_E013::DOUBLE) / nullif(m.B12001_E001::DOUBLE, 0) AS married,
    (m.B12001_E003::DOUBLE + m.B12001_E012::DOUBLE) / nullif(m.B12001_E001::DOUBLE, 0) AS single
  FROM (SELECT * FROM ${table("b19013")} WHERE GEO_ID LIKE '1500000US%' OR GEO_ID LIKE '1400000US%') i
  LEFT JOIN ${table("b01003")} p USING (GEO_ID) LEFT JOIN ${table("b01001")} a USING (GEO_ID) LEFT JOIN ${table("b12001")} m USING (GEO_ID)`);
await db.run(`CREATE TABLE bg AS SELECT GEOID AS g, STATEFP || COUNTYFP AS county, ALAND::DOUBLE AS land, geom FROM ${shape("bg")}`);
await db.run(`CREATE TABLE tract AS SELECT GEOID AS g, ALAND::DOUBLE AS land, STATEFP || COUNTYFP AS county, NAMELSADCO AS name FROM ${shape("tract")}`);
await db.run(`CREATE TABLE spot AS SELECT p.id, min(bg.g) AS g FROM '${places}' p JOIN bg ON ST_Contains(bg.geom, ST_Point(p.lng, p.lat)) GROUP BY 1`);
const share = (name: string) => `round(1000 * coalesce(b.${name}, t.${name}))::INTEGER AS ${name}`;
const areas = new Map((await rows<Area>(`SELECT s.id, s.g AS block, bg.county, coalesce(b.income, t.income)::INTEGER AS income,
    round(coalesce(b.people / nullif(bg.land, 0), t.people / nullif(tract.land, 0)) * 2589988)::INTEGER AS density,
    round(1000 * t.married)::INTEGER AS married, round(1000 * t.single)::INTEGER AS single, ${["a21", "a35", "a45", "a65"].map(share).join(", ")}
  FROM spot s JOIN bg ON bg.g = s.g LEFT JOIN acs b ON b.g = s.g LEFT JOIN acs t ON t.g = substr(s.g, 1, 11) LEFT JOIN tract ON tract.g = substr(s.g, 1, 11)`)).map((area) => [area.id, area]));
const counties = await rows<{ county: string; name: string }>("SELECT county, min(name) AS name FROM tract GROUP BY 1 ORDER BY 1");
say(`Area facts for ${areas.size.toLocaleString()} listings, ${counties.length.toLocaleString()} counties`);

/* ---------- Jobs within a mile ---------- */

const JOB_CELL = 0.03;
const jobCells = new Map<number, number[]>();
const jobCell = (lat: number, lng: number) => Math.floor(lat / JOB_CELL) * 100_000 + Math.floor((lng + 180) / JOB_CELL);
async function eachLine(path: string, read: (cells: string[]) => void) {
  for await (const line of createInterface({ input: createReadStream(path).pipe(createGunzip()) })) read(line.replace(/"/g, "").split(","));
}
for (const state of states) {
  const jobs = new Map<string, number>();
  const year = Array.from({ length: 10 }, (_, i) => 2024 - i).find((y) => existsSync(file("jobs", `${state}_${y}.gz`)));
  await eachLine(file("jobs", `${state}_${year}.gz`), ([block, total]) => void (Number(total) > 0 && jobs.set(block, Number(total))));
  let at: [number, number] | null = null;
  await eachLine(file("jobs", `${state}_x.gz`), (cells) => {
    // Names with commas shift the later columns, so count the coordinates from the end.
    if (!at) at = [cells.indexOf("blklatdd") - cells.length, cells.indexOf("blklondd") - cells.length];
    const total = jobs.get(cells[0]);
    if (!total) return;
    const lat = Number(cells.at(at[0]));
    const lng = Number(cells.at(at[1]));
    const key = jobCell(lat, lng);
    const cell = jobCells.get(key);
    if (cell) cell.push(lat, lng, total);
    else jobCells.set(key, [lat, lng, total]);
  });
}
function jobsNear(at: { lat: number; lng: number }) {
  let total = 0;
  const across = Math.ceil(1 / (69 * Math.cos((at.lat * Math.PI) / 180)) / JOB_CELL);
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -across; j <= across; j += 1) {
      const cell = jobCells.get(jobCell(at.lat, at.lng) + i * 100_000 + j) ?? [];
      for (let k = 0; k < cell.length; k += 3) if (milesBetween(at, { lat: cell[k], lng: cell[k + 1] }) <= 1) total += cell[k + 2];
    }
  }
  return total;
}
say("Jobs read");

/* ---------- Distances and rows ---------- */

type Mark = { id: string; lat: number; lng: number };
const marks: Record<Landmark, Mark[]> = { gym: [], grocery: [], yoga: [], kava: [], smoke: [] };
for (const row of raw) {
  const mark = landmarkOf({ name: row.name ?? "", category: row.cat ?? "" });
  if (mark) marks[mark].push({ id: row.id, lat: row.lat, lng: row.lng });
}
const grids = Object.fromEntries(Object.entries(marks).map(([key, list]) => [key, new PointGrid(list, key === "kava" ? 0.5 : 0.03)])) as Record<Landmark, PointGrid<Mark>>;
/** Hundredths of a mile to the nearest one that is not this listing itself (or a copy of it at the same spot). */
function near(kind: Landmark, row: Mark, limit: number) {
  const hit = grids[kind].nearest(row, limit, (item, miles) => item.id === row.id || (miles < 0.01 && landmarkIds[kind].has(row.id)));
  return hit ? Math.min(32_767, Math.round(hit.miles * 100)) : null;
}
const landmarkIds = Object.fromEntries(Object.entries(marks).map(([key, list]) => [key, new Set(list.map((item) => item.id))])) as Record<Landmark, Set<string>>;

const licensed = new Set<string>(LICENSE_STATES);
const out: Record<string, unknown>[] = [];
for (const row of raw) {
  const area = areas.get(row.id);
  const state = area ? stateFromFips(area.county.slice(0, 2)) : null;
  if (!area || !state || !row.name) continue;
  const listing = { name: row.name, category: row.cat ?? "", brand: row.brand, website: row.web };
  const chain = isChain(listing, Math.max(alike.get(`site ${siteOf(row.web)}`) ?? 0, alike.get(`brand ${row.brand}`) ?? 0));
  let types = leadTypesOf(listing, chain);
  // Open, or a liquor store in a state whose license file settles it.
  if (!(row.os === "open" && row.conf >= OPEN_CONFIDENCE)) types = types.filter((type) => type === "Liquor Store" && licensed.has(state));
  if (!types.length) continue;
  out.push({
    id: row.id, kinds: kindsMask(types), state, county: area.county, name: row.name.trim(), address: row.street?.trim() || null, city: row.city?.trim() || null,
    zip: zip5(row.zip), phone: row.phone, website: row.web, chain, lat: Math.round(row.lat * 1e6) / 1e6, lng: Math.round(row.lng * 1e6) / 1e6, cell: cellOf(row.lat, row.lng),
    income: area.income, density: area.density, jobs: jobsNear(row), married: area.married, single: area.single,
    age_21: area.a21, age_35: area.a35, age_45: area.a45, age_65: area.a65,
    near_gym: near("gym", row, 50), near_grocery: near("grocery", row, 50), near_yoga: near("yoga", row, 50), near_kava: near("kava", row, 100), near_smoke: near("smoke", row, 50),
  });
}
say(`${out.length.toLocaleString()} usable listings`);
const religion = religionShares(XLSX.utils.sheet_to_json(XLSX.read(readFileSync(file("religion.xlsx"))).Sheets["2020 Group by County"]));
const countyRows = counties.flatMap((item) => {
  const state = stateFromFips(item.county.slice(0, 2));
  return state ? [{ fips: item.county, state, name: item.name, religion: religion.get(item.county) ?? null }] : [];
});
writeFileSync(file("built.json"), JSON.stringify({ release, places: out.length, counties: countyRows.length }));

/* ---------- Save ---------- */

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
/** The database's own name in its address, with or without the pooler. */
const endpointOf = (address: string) => new URL(address).host.split(".")[0].replace(/-pooler$/, "");
if (process.env.DATABASE_URL && endpointOf(process.env.DATABASE_URL) !== endpointOf(url)) {
  throw new Error("DATABASE_URL and DATABASE_URL_UNPOOLED point to different databases. Set both to the one to load.");
}
if (!args.includes("--yes")) {
  say(`Built, not saved. Add --yes --host ${endpointOf(url)} to replace the lead_* store tables in ${new URL(url).host}.`);
  process.exit(0);
}
if (/ep-floral-band/.test(url)) throw new Error("That is the old database. Never write to it.");
if (option("--host") !== endpointOf(url)) throw new Error(`This would write to ${endpointOf(url)}. Add --host ${endpointOf(url)} if that is right. Nothing was changed.`);
const sql = neon(url);
say(`Saving to ${new URL(url).host}`);
for (const statement of leadFinderSchemaStatements.filter((text) => !text.includes("lead_reports"))) await sql.query(statement);
const [last] = await sql.query("SELECT row_count FROM lead_sources WHERE key = 'places'");
if (last && out.length < Number(last.row_count) * 0.8 && !args.includes("--force")) {
  throw new Error(`Only ${out.length} listings, against ${last.row_count} in the last load. Nothing was changed. Add --force if that is right.`);
}
const columns = Object.keys(out[0]);
// Loaded beside the live table and swapped in one step, so a failed load changes nothing.
await sql.query("DROP TABLE IF EXISTS lead_places_next");
await sql.query("CREATE UNLOGGED TABLE lead_places_next (LIKE lead_places INCLUDING DEFAULTS)");
const batches = Array.from({ length: Math.ceil(out.length / 3000) }, (_, i) => out.slice(i * 3000, i * 3000 + 3000));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let batch = batches.shift(); batch; batch = batches.shift()) {
    await sql.query(`INSERT INTO lead_places_next (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::lead_places_next, $1::jsonb)`, [JSON.stringify(batch)]);
  }
}));
const [{ saved }] = await sql.query("SELECT count(*)::int AS saved FROM lead_places_next");
if (saved !== out.length) throw new Error(`Saved ${saved} of ${out.length} listings. Nothing was changed.`);
const by = "Data load";
const source = (key: string, date: string, total: number) =>
  sql`INSERT INTO lead_sources (key, data_date, row_count, loaded_by) VALUES (${key}, ${date}, ${total}, ${by})
      ON CONFLICT (key) DO UPDATE SET data_date = excluded.data_date, row_count = excluded.row_count, loaded_by = excluded.loaded_by, loaded_at = now()`;
await sql.transaction([
  sql`TRUNCATE lead_places`,
  sql.query(`INSERT INTO lead_places (${columns}) SELECT ${columns} FROM lead_places_next ORDER BY state, county`),
  sql`DROP TABLE lead_places_next`,
  sql`DELETE FROM lead_counties`,
  sql`INSERT INTO lead_counties SELECT * FROM jsonb_to_recordset(${JSON.stringify(countyRows)}::jsonb) AS r(fips char(5), state char(2), name text, religion jsonb)`,
  source("places", release.slice(0, 10), out.length),
  source("acs", `${ACS_YEAR - 4}-${ACS_YEAR}`, areas.size),
  source("jobs", `2023${olderJobs.length ? ` (${olderJobs.join(", ")})` : ""}`, states.length),
  source("religion", "2020", countyRows.filter((row) => row.religion).length),
]);
await sql.query("ANALYZE lead_places");
const today = new Date().toISOString().slice(0, 10);
let failed = 0;
for (const state of LICENSE_STATES) {
  try {
    say(`${state}: ${(await refreshLicenses(sql, state, by, today, args.includes("--force"))).toLocaleString()} active licenses`);
  } catch (error) {
    failed += 1;
    say(`${state} licenses not refreshed: ${error instanceof Error ? error.message : error}`);
  }
}
say(failed ? `Stores saved. ${failed} license files were not refreshed.` : "Done");
process.exit(failed ? 1 : 0);
