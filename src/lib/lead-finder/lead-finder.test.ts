import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { LEAD_TYPES, type LeadType } from "@/config/lead-finder";
import { isChain, kindsMask, leadTypesOf, typeBit } from "@/lib/lead-finder/classify";
import { csvRows, sortRows, storeColumns, webLink } from "@/lib/lead-finder/columns";
import { parseCsv } from "@/lib/lead-finder/csv";
import { areaFiltersFor, describeFilters, readFilters } from "@/lib/lead-finder/filters";
import { LicenseBook } from "@/lib/lead-finder/license-book";
import { firstZippedFile, isoDay } from "@/lib/lead-finder/licenses";
import { addressKey, compareStores, streetParts, unitOf } from "@/lib/lead-finder/match";
import { religionShares } from "@/lib/lead-finder/religion";
import { fitReport, scaled } from "@/lib/lead-finder/run";
import { buildReport, measureCoverage, partnersAt, type CompanyRow, type DoorRow, type PlaceRow } from "@/lib/lead-finder/report";

const typesOf = (name: string, category: string, alike = 1) => {
  const listing = { name, category, brand: null, website: null };
  return leadTypesOf(listing, isChain(listing, alike));
};

const place = (id: string, name: string, address: string, more: Partial<PlaceRow> = {}): PlaceRow => ({
  id, name, address, city: "Tampa", state: "FL", zip: "33602", countyFips: "12057", phone: null, website: null, chain: false, lat: 27.95, lng: -82.46,
  income: 50000, density: 3000, jobs: 900, married: 40, single: 35, age21: 20, age35: 15, age45: 25, age65: 15, gym: 1, grocery: 1, yoga: 2, kava: null, smoke: 0.4, ...more,
});
const company = (id: string, name: string, address: string, type: string | null, more: Partial<CompanyRow> = {}): CompanyRow => ({
  id, name, address: `${address}, Tampa, FL`, city: "Tampa", zip: "33602", type, lat: 27.95, lng: -82.46, href: `/locations/${id}`, ...more,
});
const door = (id: string, name: string, more: Partial<DoorRow> = {}): DoorRow => ({
  id, name, address: "1 Bay St, Tampa, FL", city: "Tampa", region: "FL", lat: 27.95, lng: -82.46, href: null, past: false, industry: "Smoke/Head Shop", lastOrder: "2026-12-01", ...more,
});
const report = (over: Partial<Parameters<typeof buildReport>[0]>) =>
  buildReport({
    filters: { type: "Smoke/Head Shop", state: "FL" }, places: [], companies: [], doors: [], partners: [], licenses: [], sources: [],
    counties: [{ fips: "12057", name: "Hillsborough County", religion: null }], coverage: { found: 0, customers: 0, stateFound: 0, stateCustomers: 0 }, ...over,
  });

test("listings get the right Industry Types", () => {
  assert.deepEqual(typesOf("Shell", "gas_station"), ["C-Stores"]);
  assert.ok(typesOf("Sprouts Farmers Market", "specialty_foods_store", 500).includes("Natural Chain Grocery"));
  assert.ok(typesOf("Capella Market", "specialty_foods_store").includes("Independent Grocery"));
  assert.ok(typesOf("Deviant Kava", "cafe").includes("Kava Bars"));
  assert.ok(!typesOf("Kava House", "coffee_shop").includes("Kava Bars"));
  for (const [name, category] of [["99 Cents Only Stores", "convenience_store"], ["Horseshoe Mart", "convenience_store"], ["7-Eleven - Closed", "convenience_store"], ["Genji Sushi", "grocery_store"], ["Shine Blow Dry Bar", "bar"]]) {
    assert.ok(!typesOf(name, category).some((type) => type !== "On-Premise"), name);
  }
  assert.ok(typesOf("Fourteen Carrot Whole Foods", "health_food_store").includes("Independent Grocery"));
  assert.ok(typesOf("Kroger", "grocery_store").includes("Conventional Grocery"));
  assert.ok(typesOf("ABC Liquors", "liquor_store").includes("Liquor Store"));
});

test("each Industry Type keeps its own bit", () => {
  assert.equal(new Set(LEAD_TYPES.map(typeBit)).size, LEAD_TYPES.length);
  const some: LeadType[] = ["C-Stores", "Kava Bars"];
  assert.equal(kindsMask(some), typeBit("C-Stores") | typeBit("Kava Bars"));
});

test("stores match on name and address, not on the city's name", () => {
  const at = (name: string, address: string) => ({ names: [name], address, city: "Winston-Salem", zip: "27101" });
  assert.equal(compareStores(at("Smoke Rings", "100 Main Street"), at("Smoke Rings Smoke Shop", "100 Main St"), 0.01), "match");
  assert.notEqual(compareStores(at("Smoke Rings - Winston-Salem", "100 Main St"), at("Dive Bar Winston-Salem", "900 Elm St"), 0.2), "match");
  assert.equal(addressKey("100 N. Main Street, Suite 4", "33602-1234"), addressKey("100 North Main St", "33602"));
});

test("a report leaves out HubSpot companies and lists past and uncertain ones apart", () => {
  const result = report({
    places: [
      place("new", "Cloud Nine Vapes", "10 Oak St", { lat: 27.99 }),
      place("have", "Gulf Tobacco", "20 Pine St"),
      place("past", "Harbor Smoke Shop", "30 Elm St"),
      place("maybe", "Totally Different", "40 Cedar St"),
    ],
    companies: [
      company("c1", "Gulf Tobacco", "20 Pine Street", "Mature Customer"),
      company("c2", "Harbor Smoke Shop", "30 Elm Street", "Past Customer"),
      company("c3", "Bayside Glass", "40 Cedar Street", "Prospect"),
    ],
    doors: [door("c1", "Gulf Tobacco"), door("c2", "Harbor Smoke Shop", { past: true })],
  });
  assert.deepEqual(result.leads.map((lead) => lead.id), ["new"]);
  assert.deepEqual(result.possible.map((lead) => [lead.id, lead.maybe?.name]), [["maybe", "Bayside Glass"]]);
  assert.deepEqual(result.winBack.map((row) => [row.id, row.listed]), [["c2", true]]);
  // Distance is to the current customer, never the past one.
  assert.equal(result.leads[0].customer?.name, "Gulf Tobacco");
  assert.equal(result.counts.inHubSpot, 1);
});

test("a past record next to a current one is still a customer", () => {
  const result = report({
    places: [place("a", "Gulf Tobacco", "20 Pine St")],
    companies: [company("c1", "Gulf Tobacco", "20 Pine St", "Past Customer"), company("c2", "Gulf Tobacco", "20 Pine St", "Key Customer")],
  });
  assert.equal(result.leads.length + result.possible.length, 0);
  assert.equal(result.counts.inHubSpot, 1);
});

test("Florida liquor stores need an active license at the address", () => {
  const places = [place("yes", "Palm Liquors", "10 Oak St"), place("no", "Reef Liquors", "99 Reef Rd", { lat: 28.1 })];
  const licenses = [{ key: addressKey("10 OAK STREET", "33602")!, number: "BEV1", type: "Package store", name: "PALM LIQUORS", expires: "2027-03-31" }];
  const florida = report({ filters: { type: "Liquor Store", state: "FL" }, places, licenses });
  assert.deepEqual(florida.leads.map((lead) => [lead.id, lead.license?.number]), [["yes", "BEV1"]]);
  assert.equal(florida.counts.noLicense, 1);
  const smoke = report({ places });
  assert.equal(smoke.licenseChecked, false);
  assert.match(storeColumns(false).find((column) => column.key === "license")!.text(smoke.leads[0]), /License not checked/);
});

test("the same store listed twice is one lead", () => {
  const result = report({ places: [place("a", "Cloud Nine", "10 Oak St"), place("b", "Cloud Nine Vapes", "10 Oak Street")] });
  assert.equal(result.leads.length, 1);
  assert.equal(result.counts.repeats, 1);
});

test("distance and DSD filters", () => {
  const places = [place("near", "Near", "1 A St", { lat: 27.96 }), place("far", "Far", "2 B St", { lat: 29 })];
  const doors = [door("d", "Customer")];
  assert.deepEqual(report({ places, doors, filters: { type: "Smoke/Head Shop", state: "FL", within: 5 } }).leads.map((lead) => lead.id), ["near"]);
  const partners = [{ id: "p", name: "Partner", states: [], counties: [], metros: [{ lat: 27.95, lng: -82.46 }] }];
  assert.deepEqual(report({ places, partners, filters: { type: "Smoke/Head Shop", state: "FL", partner: "none" } }).leads.map((lead) => lead.id), ["far"]);
  assert.equal(partnersAt([{ id: "p", name: "P", states: [], counties: ["FL|hillsborough"], metros: [] }], "FL", "Hillsborough County", null).length, 1);
});

test("coverage counts current customers found by name or address", () => {
  const listings = [place("a", "Gulf Tobacco", "1 Bay Street")];
  const found = measureCoverage([door("d1", "Gulf Tobacco"), door("d2", "Elsewhere", { address: "9 Far Rd", lat: 30 })], new Map([["d1", "33602"]]), listings, "FL");
  assert.deepEqual(found, { found: 1, customers: 2, stateFound: 1, stateCustomers: 2 });
});

test("filters from the browser are checked", () => {
  assert.deepEqual(readFilters({}), { error: "Choose an Industry Type." });
  assert.deepEqual(readFilters({ type: "Kava Bars", state: "ZZ" }), { error: "Choose a state." });
  assert.deepEqual(readFilters({ type: "Kava Bars", state: "FL", county: "x'; --", within: "5", incomeMin: "abc", junk: 1 }), { type: "Kava Bars", state: "FL", within: 5 });
  assert.ok(!areaFiltersFor("Independent Grocery").some((filter) => filter.key === "groceryMax"));
  assert.equal(describeFilters({ type: "Kava Bars", state: "FL", within: 5, incomeMin: 60000 }), "Kava Bars, Florida, within 5 mi of a customer, median income at least $60,000");
});

test("blanks sort last both ways, and the CSV has every column", () => {
  const rows = [place("a", "A", "1", { zip: null }), place("b", "B", "2")].map((row, at) => ({ ...row, county: null, license: null, partners: [], customer: at ? null : { name: "C", href: null, miles: 3 } }));
  const columns = storeColumns(false);
  for (const dir of ["asc", "desc"] as const) assert.deepEqual(sortRows(rows, columns, { key: "miles", dir }).map((row) => row.id), ["a", "b"]);
  assert.equal(csvRows(rows, columns)[0].length, columns.length);
});

test("only web addresses become links", () => {
  assert.equal(webLink("javascript:alert(1)"), null);
  assert.equal(webLink("example.com/a"), "https://example.com/a");
});

test("license files are read", () => {
  assert.deepEqual(parseCsv('note\nA,B\n"x, ""y""",2\r\n', 1), [{ A: 'x, "y"', B: "2" }]);
  assert.deepEqual(["09/30/2027", "31-JAN-2027", "2027-01-31T00:00:00", ""].map(isoDay), ["2027-09-30", "2027-01-31", "2027-01-31", null]);
  const data = deflateRawSync(Buffer.from("hello"));
  const local = Buffer.alloc(31);
  local.writeUInt16LE(1, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(data.length, 20);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(local.length + data.length, 16);
  assert.equal(firstZippedFile(Buffer.concat([local, data, entry, end])).toString(), "hello");
});

test("religion is grouped with no race-based group", () => {
  const shares = religionShares([
    { FIPS: "01001", "Group Name": "Catholic Church", "Adherents as % of Total Population": 0.1 },
    { FIPS: "01001", "Group Name": "Reform Judaism", "Adherents as % of Total Population": 0.02 },
    { FIPS: "01001", "Group Name": "Something Else", "Adherents as % of Total Population": 0.05 },
    { FIPS: "01001", "Adherents as % of Total Population": 0.9 },
  ]);
  const county = shares.get("01001")!;
  assert.deepEqual([county.catholic, county.jewish, county.other, county.total], [10, 2, 5, 17]);
});

test("no score or best-lead wording, since no score passed testing", () => {
  const folder = join(process.cwd(), "src/components/lead-finder");
  for (const name of readdirSync(folder)) {
    const text = readFileSync(join(folder, name), "utf8");
    assert.doesNotMatch(text, /best lead|top lead|tested score|hot lead/i, name);
  }
});

test("one road written many ways is one street", () => {
  const street = (address: string) => streetParts(address)?.street;
  for (const same of [
    ["4909 S US Hwy 1", "4909 S US-1", "4909 Highway 1", "4909 South U.S. 1", "4909 US 1", "4909 US #1", "4909 US Highway One"],
    ["10819 FM 2222", "10819 FM2222", "10819 Ranch Road 2222", "10819 RM-2222"],
    ["6809 NE US Hwy 301", "6809 US-301"], ["500 Interstate 35", "500 I-35"], ["9 Farm to Market 2222", "9 FM 2222"], ["7 TX-36", "7 State Hwy 36"], ["100 Ranch Rd #5", "100 Ranch Rd"],
    ["500 State Road 7", "500 SR 7", "500 N State Rd 7"],
    ["12 First Ave", "12 1st Ave"], ["12 120th St", "12 120 Street"], ["9 Mount Vernon Ave", "9 Mt. Vernon Ave"],
  ]) assert.equal(new Set(same.map(street)).size, 1, same.join(" / "));
  assert.notEqual(street("12 State St"), street("12 Main St"));
  assert.notEqual(street("12 US Hwy 1"), street("12 US Hwy 19"));
  assert.equal(street("5 Road Runner Way"), "rd");
});

test("a license is found when the address is written differently, but only under the same name", () => {
  const row = (key: string, name: string) => ({ key, name, number: name, type: "Package store", expires: null });
  const book = new LicenseBook([row("1162|main|32708", "WINTER SPRINGS LIQUORS"), row("2214|bijou|80918", "CHEERS LIQUOR MART"), row("50|oak|33602", "PALM LIQUORS")]);
  const find = (name: string, address: string, zip: string) => book.find({ name, address, zip })?.name ?? null;
  assert.equal(find("Winter Springs Liquors", "1164 Main St", "32708"), "WINTER SPRINGS LIQUORS");
  assert.equal(find("Cheers Liquor Mart", "2214 Bijou St", "80909"), "CHEERS LIQUOR MART");
  assert.equal(find("Anything At All", "50 Oak St", "33602"), "PALM LIQUORS");
  assert.equal(find("Reef Liquors", "1164 Main St", "32708"), null);
  assert.equal(find("Reef Liquors", "50 Elm St", "33602"), null);
  assert.equal(find("Palm Liquors", "50 Oak St", "32708"), null);
  // Words any liquor store uses are not a name in common.
  assert.equal(new LicenseBook([row("100|elm|33602", "LIQUOR STORE INC")]).find({ name: "Liquor Store", address: "100 Oak St", zip: "33602" }), null);
  assert.equal(new LicenseBook([row("100|elm|33602", "BEVERAGE DEPOT")]).find({ name: "Beverage Barn", address: "100 Oak St", zip: "33602" }), null);
});

test("a customer with no map position is still found by its street address", () => {
  const bare = { lat: null, lng: null };
  const result = report({
    places: [place("a", "Arco", "10 Oak St"), place("b", "Harbor Smoke Shop", "20 Pine St"), place("c", "Third Vapes", "30 Elm St")],
    companies: [
      company("c1", "Arco AM PM - Oak", "10 Oak Street", "Key Customer", { ...bare, zip: null }),
      company("c2", "Harbor Smoke", "20 Pine St", "Past Customer", { ...bare, zip: "33699", city: null }),
      company("c3", "No Address", "", "Prospect", { ...bare, zip: null, address: null, inState: true }),
    ],
  });
  assert.deepEqual(result.leads.map((lead) => lead.id), ["c"]);
  assert.deepEqual(result.possible.map((lead) => lead.id), ["b"]);
  assert.equal(result.unchecked, 1);
});

test("a Past Customer is placed in its county even when no listing there fits the filters", () => {
  const input = {
    companies: [company("p", "Old Friend", "1 Far Rd", "Past Customer", { lat: 28.5, lng: -82.46 })], doors: [door("p", "Old Friend", { past: true })],
    countyPoints: [{ lat: 27.95, lng: -82.46, countyFips: "12057" }, { lat: 28.5, lng: -82.45, countyFips: "12101" }],
  };
  assert.equal(report({ ...input, filters: { type: "Smoke/Head Shop", state: "FL", county: "12057" } }).winBack.length, 0);
  assert.equal(report({ ...input, filters: { type: "Smoke/Head Shop", state: "FL", county: "12101" } }).winBack.length, 1);
});

test("filter values fit the database columns", () => {
  assert.deepEqual([scaled(1.1, 100), scaled(0.29, 100), scaled(12.34, 10), scaled(400, 100), scaled(55000.5, 1), scaled(10_000_000, 1)], [110, 29, 123, 32767, 55001, 10_000_000]);
});

test("a report too large to send loses its farthest leads only", () => {
  const full = report({ places: Array.from({ length: 50 }, (_, at) => place(String(at), `Store ${at}`, `${at + 1} Oak St`, { lat: 27 + at / 10 })) });
  const small = fitReport(full, 9000);
  assert.ok(small.leads.length > 0 && small.leads.length < 50 && Buffer.byteLength(JSON.stringify(small)) <= 9000);
  assert.deepEqual(small.leads, full.leads.slice(0, small.leads.length));
  assert.equal(small.counts.leads, 50);
});

test("a store name cannot run as a spreadsheet formula", () => {
  const row = { ...place("a", "-2+3+cmd|' /C calc'!A0", "1 A St"), county: null, license: null, partners: [], customer: null };
  assert.ok(csvRows([row], storeColumns(false))[1][0].startsWith("'-2"));
  assert.ok(csvRows([{ ...row, name: " \u22122+3+cmd" }], storeColumns(false))[1][0].startsWith("'-2"));
});

test("a license belongs to the store at its address, whatever order the listings come in", () => {
  const places = [place("a", "King Liquors", "1200 Main St", { lat: 27.96 }), place("b", "King Food Mart Liquor", "1212 Main St")];
  const licenses = [{ key: "1212|main|33602", number: "BEV9", type: "Package store", name: "KING FOOD MART LIQUOR", expires: null }];
  for (const order of [places, [...places].reverse()]) {
    assert.deepEqual(report({ filters: { type: "Liquor Store", state: "FL" }, places: order, licenses }).leads.map((lead) => lead.id), ["b"]);
  }
});

test("two liquor stores at one street number keep their own licenses, in either order", () => {
  const places = [place("ace", "Ace Liquors", "1200 Main St Ste 1"), place("zed", "Zed Wine and Spirits", "1200 Main St Ste 9")];
  const licenses = [
    { key: "1200|main|33602", number: "L1", type: "Package store", name: "ACE LIQUORS", expires: null },
    { key: "1200|main|33602", number: "L2", type: "Package store", name: "ZED WINE AND SPIRITS", expires: null },
  ];
  for (const order of [places, [...places].reverse()]) {
    const result = report({ filters: { type: "Liquor Store", state: "FL" }, places: order, licenses });
    assert.deepEqual(result.leads.map((lead) => [lead.id, lead.license?.number]).sort(), [["ace", "L1"], ["zed", "L2"]]);
    assert.equal(result.counts.repeats, 0);
  }
});

test("an old listing at a license's address does not take the license of the store named on it", () => {
  const places = [place("old", "Old Bob's Liquor", "4909 S US Hwy 1"), place("new", "New Liquor Outlet", "4909 South Dixie Hwy")];
  const licenses = [{ key: addressKey("4909 S US Hwy 1", "33602")!, number: "L7", type: "Package store", name: "NEW LIQUOR OUTLET", expires: null }];
  for (const order of [places, [...places].reverse()]) {
    const result = report({ filters: { type: "Liquor Store", state: "FL" }, places: order, licenses });
    assert.deepEqual(result.leads.map((lead) => [lead.id, lead.license?.number]), [["new", "L7"]]);
  }
  assert.match(storeColumns(true).find((column) => column.key === "license")!.text({ ...places[1], county: null, license: licenses[0], customer: null, partners: [] }), /NEW LIQUOR OUTLET/);
});

test("stores in one plaza with their own suite numbers are two stores", () => {
  const result = report({ places: [place("a", "Cloud 9 Smoke", "1200 Main St Ste 1"), place("b", "Vape Kings", "1200 Main St Ste 9")] });
  assert.equal(result.leads.length, 2);
  assert.equal(report({ places: [place("a", "Cloud 9 Smoke", "1200 Main St"), place("b", "Cloud Nine Smoke", "1200 Main Street")] }).leads.length, 1);
});

test("a customer whose map pin is off is still found at its street address", () => {
  const result = report({
    places: [place("a", "Cloud 9 Smoke", "500 Elm St")],
    companies: [company("c", "Smith Enterprises LLC", "500 Elm St", "Key Customer", { lat: 27.967, lng: -82.46 })],
  });
  assert.equal(result.leads.length, 0);
  assert.deepEqual(result.possible.map((lead) => lead.maybe?.name), ["Smith Enterprises LLC"]);
});

test("a listed store with no license found is listed apart, unless HubSpot has it", () => {
  const result = report({
    filters: { type: "Liquor Store", state: "FL" },
    places: [place("a", "Liquor Store", "4909 US Hwy 1", { lat: 28.3 }), place("b", "Bay Liquors", "20 Pine St")],
    companies: [company("c", "Bay Liquors", "20 Pine St", "Key Customer")],
  });
  assert.equal(result.counts.noLicense, 2);
  assert.deepEqual(result.unlicensed?.map((lead) => lead.id), ["a"]);
  assert.equal(result.leads.length, 0);
  assert.equal(report({ places: [place("a", "Cloud Nine", "10 Oak St")] }).unlicensed, undefined);
});

test("a distributor is not a current customer for distance", () => {
  const near = { lat: 27.951, lng: -82.46 };
  const result = report({
    places: [place("a", "Cloud Nine", "10 Oak St")],
    doors: [door("d", "Warehouse", { ...near, industry: "Sub-Distributor" }), door("s", "Shop", { lat: 28.2, lng: -82.46 })],
  });
  assert.equal(result.leads[0].customer?.name, "Shop");
});

test("units are read from an address, not road numbers", () => {
  assert.deepEqual(
    ["1200 Main St Ste 9", "1200 Main St, Unit B", "1200 Main St #12", "4909 US Hwy #1", "1200 Main St", "1200 Old Dixie Hwy #4", "1200 State Road #7", "10 County Road #12", "1 Elm St Bldg 2 Ste 5", "1 Elm St Suite A-1", "5 Ranch Rd #5", "200 E Main St Ste 100-B", "3 North US Hwy #1", "9 Route 66 #3"].map(unitOf),
    ["9", "b", "12", null, null, "4", null, null, "5", "a-1", "5", "100-b", null, "3"],
  );
});

test("a second listing of one store does not take a neighbour's license", () => {
  const licenses = [
    { key: "1200|main|33602", number: "L1", type: "Package store", name: "ACE LIQUORS", expires: null },
    { key: "1200|main|33602", number: "L2", type: "Package store", name: "ZED WINE AND SPIRITS", expires: null },
  ];
  const places = [place("a1", "Ace Liquors", "1200 Main St"), place("a2", "Ace Liquor Store", "1200 Main Street")];
  for (const order of [places, [...places].reverse()]) {
    const result = report({ filters: { type: "Liquor Store", state: "FL" }, places: order, licenses });
    assert.deepEqual(result.leads.map((lead) => lead.license?.number), ["L1"]);
    assert.equal(result.counts.repeats, 1);
  }
  // One store holding two licenses under its own name is still one store.
  const both = [{ ...licenses[0], number: "B1", name: "BAY LIQUORS" }, { ...licenses[0], number: "B2", name: "BAY LIQUORS" }];
  assert.equal(report({ filters: { type: "Liquor Store", state: "FL" }, places: [place("b1", "Bay Liquors", "1200 Main St"), place("b2", "Bay Liquors", "1200 Main Street")], licenses: both }).leads.length, 1);
});

test("a customer at a license's address blocks the store holding that license", () => {
  const licenses = [{ key: addressKey("4909 S US Hwy 1", "33602")!, number: "L7", type: "Package store", name: "NEW LIQUOR OUTLET", expires: null }];
  const places = [place("old", "Joe's Package", "4909 S US Hwy 1"), place("new", "New Liquor Outlet", "4909 South Dixie Hwy")];
  const companies = [company("c", "Joe's Package", "4909 S US Hwy 1", "Key Customer", { lat: 27.952, lng: -82.46 })];
  const result = report({ filters: { type: "Liquor Store", state: "FL" }, places, licenses, companies });
  assert.equal(result.leads.length, 0);
  assert.deepEqual(result.unlicensed, []);
});

test("a store of another name at a licensed store's address is listed apart, not dropped as a repeat", () => {
  const licenses = [{ key: "100|main|33602", number: "L9", type: "Package store", name: "BOBS LIQUORS", expires: null }];
  const places = [place("bob", "Bob's Liquors", "110 Main St"), place("joe", "Joe's Package", "100 Main St", { lat: 28.2 })];
  const result = report({ filters: { type: "Liquor Store", state: "FL" }, places, licenses });
  assert.deepEqual(result.leads.map((lead) => lead.id), ["bob"]);
  assert.deepEqual(result.unlicensed?.map((lead) => lead.id), ["joe"]);
  assert.equal(result.counts.repeats, 0);
});

test("a customer in another suite at the street number does not hide a licensed store", () => {
  const licenses = [{ key: "100|main|33602", number: "L1", type: "Package store", name: "BOBS LIQUORS", expires: null }];
  const places = [place("bob", "Bob's Liquors", "100 Main St Ste 5"), place("corner", "Corner Wine", "100 Main St Ste 1")];
  const companies = [company("c", "Corner Wine", "100 Main St Ste 1", "Key Customer", { lat: 27.952, lng: -82.46 })];
  const result = report({ filters: { type: "Liquor Store", state: "FL" }, places, licenses, companies });
  assert.deepEqual([...result.leads, ...result.possible].map((lead) => lead.id), ["bob"]);
});

test("the No license found list does not depend on the listings' order", () => {
  const licenses = [{ key: "100|main|33602", number: "S1", type: "Package store", name: "SUNNY LIQUORS", expires: null }];
  const places = [place("p1", "Sunny Liquors", "1 Oak Ave"), place("p2", "Sunny Liquors", "100 Main St")];
  const lists = [places, [...places].reverse()].map((order) => report({ filters: { type: "Liquor Store", state: "FL" }, places: order, licenses }).unlicensed?.map((lead) => lead.id));
  assert.deepEqual(lists[0], lists[1]);
});
