import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareLocator, nameCloseness, splitAddress, streetKey, type LocatorCompany, looksLikeLegalName, possibleMatches, unlistedAction } from "@/lib/sources/locator/compare";

const row = (index: number, title: string, address: string) => ({ index, title, address });
const company = (id: string, name: string, street: string, city = "Austin", state = "TX", zip = "78757", listed = true): LocatorCompany => ({
  id, name, street, city, state, zip, listed,
});
const pairs = (rows: ReturnType<typeof row>[], companies: LocatorCompany[]) =>
  compareLocator(rows, companies).matches.map((match) => [match.row.index, match.company.id, match.by]);

describe("Find Us addresses", () => {
  it("reads the ways the sheet writes an address", () => {
    const want = { street: "900 N Flagler Drive", city: "Fort Lauderdale", state: "FL", zip: "33304" };
    assert.deepEqual(splitAddress("900 N Flagler Drive, Fort Lauderdale, FL, 33304"), want);
    assert.deepEqual(splitAddress("900 N Flagler Drive, Fort Lauderdale, Florida 33304-1234"), want);
    assert.deepEqual(splitAddress("900 N Flagler Drive, Fort Lauderdale FL 33304"), want);
    assert.equal(splitAddress("1051 Farmington Avenue, Farmington, CT, 6032").zip, "06032");
    assert.deepEqual(splitAddress("Madison, AL"), { street: "", city: "Madison", state: "AL", zip: "" });
    assert.deepEqual(splitAddress(", , , "), { street: "", city: "", state: "", zip: "" });
    assert.equal(splitAddress("504 Pacific Coast Highway Hermosa Beach CA 90254").street, "504 Pacific Coast Highway Hermosa Beach");
  });

  it("treats abbreviations and suites as the same street", () => {
    assert.equal(streetKey("4405 North Federal Highway, Ste 3"), streetKey("4405 N. Federal Hwy #12"));
    assert.equal(streetKey("31-18 24th ave"), streetKey("3118 24th Avenue"));
    assert.notEqual(streetKey("10 Main St"), streetKey("12 Main St"));
  });

  it("scores names", () => {
    assert.equal(nameCloseness("Mock Pit, The", "the mock pit"), 1);
    assert.ok(nameCloseness("Wild Side Smoke Shop", "Wild Side Smoke Shop - Eugene, OR") > 0.9);
    assert.equal(nameCloseness("Earth Fare", "Sprouts Farmers Market"), 0);
  });
});

describe("Find Us matching", () => {
  it("matches by street, then by a street written differently, then by name in the same city", () => {
    const rows = [
      row(0, "Kava One", "100 North Main Street Suite 4, Austin, TX, 78757"),
      row(1, "Kava Two", "1700 McHenry Blvd N, Austin, TX 78757"),
      row(2, "Kava Three", "7304 Bernet Road, Austin, TX 78757"),
      row(3, "Not a customer", "9 Elm St, Austin, TX 78757"),
    ];
    const companies = [
      company("a", "Kava One LLC", "100 N Main St"),
      company("b", "Kava Two", "1700 McHenry Ave."),
      company("c", "Kava Three", "6820 Burnet Road", "Austin", "Texas", "78701"),
      company("d", "Kava Four", "50 Oak St"),
    ];
    assert.deepEqual(pairs(rows, companies), [[0, "a", "street"], [1, "b", "near street"], [2, "c", "name and city"]]);
    const result = compareLocator(rows, companies);
    assert.deepEqual(result.unmatchedRows.map((item) => item.index), [3]);
    assert.deepEqual(result.unmatchedCompanies.map((item) => item.id), ["d"]);
    assert.deepEqual(result.matches.map((match) => match.addressDiffers), [false, true, true]);
  });

  it("matches a row written without commas, also with a wrong ZIP", () => {
    const rows = [row(0, "Wild Side", "776 E Thousand Oaks Blvd Unit C Thousand Oaks CA 91362"), row(1, "Wild Side", "19 S. 9th St. Columbia MO 65201")];
    const companies = [company("a", "Wild Side", "776 E Thousand Oaks Blvd", "Thousand Oaks", "CA", "91360"), company("b", "Wild Side", "19 S 9th St", "Columbia", "MO", "65201")];
    assert.deepEqual(pairs(rows, companies), [[0, "a", "street"], [1, "b", "street"]]);
  });

  it("uses the Census address behind the map pin too", () => {
    const pinned = { ...company("a", "Truck Stop", "County Road 437 Exit 3"), geocoded: "1639 CO RD 437, AUSTIN, TX, 78757" };
    assert.deepEqual(pairs([row(0, "Truck Stop", "1639 County Rd 437, Austin, TX 78757")], [pinned]), [[0, "a", "street"]]);
  });

  it("prefers a listed company over a past one, but never over the store the row names", () => {
    const at = "200 Mall Dr, Austin, TX 78757";
    const past = company("past", "Kava Bar", "200 Mall Dr", "Austin", "TX", "78757", false);
    assert.deepEqual(pairs([row(0, "Kava Bar", at)], [past, company("now", "Kava Bar Austin", "200 Mall Dr")]), [[0, "now", "street"]]);
    assert.deepEqual(pairs([row(0, "Kava Bar", at)], [company("other", "Vape Hut", "200 Mall Dr"), past]), [[0, "past", "street"]]);
  });

  it("uses each company once and reports a second row for the same store", () => {
    const rows = [row(0, "Moon Mountain", "3054 Cypress Gardens RD, Austin, TX, 78757"), row(1, "Moon Mountain Cafe", "3054 Cypress Gardens Road, Austin, TX 78757")];
    const result = compareLocator(rows, [company("a", "Moon Mountain", "3054 Cypress Gardens Rd")]);
    assert.deepEqual(result.matches.map((match) => match.row.index), [0]);
    assert.deepEqual(result.duplicates.map((item) => [item.row.index, item.company.id]), [[1, "a"]]);
    assert.equal(result.unmatchedRows.length, 0);
  });

  it("finds a chain store HubSpot has no street for, when only one fits in that city", () => {
    const noStreet = company("a", "Earth Fare – Austin, TX", "", "Austin", "TX", "");
    const rows = [row(0, "Earth Fare", "2405 SW 27th Ave Ste 101, Austin, TX 78757")];
    assert.deepEqual(pairs(rows, [noStreet]), [[0, "a", "name and city"]]);
    assert.deepEqual(pairs([...rows, row(1, "Earth Fare", "9 Elm St, Austin, TX 78757")], [noStreet]), []);
  });

  it("does not guess between two stores with the same name in one city", () => {
    const companies = [company("a", "Raceway", "1 First St"), company("b", "Raceway", "2 Second St")];
    assert.deepEqual(pairs([row(0, "Raceway", "Austin, TX")], companies), []);
  });
});

describe("names that look like legal names", () => {
  it("finds LLC, Inc, Corp, Ltd and DBA as words of their own", () => {
    for (const name of ["Falcon Wings llc", "Terra Convenience (BMB Oil, INC)", "H&M Market Corp", "Manna Grocery & Deli LLC.", "SQUARE K LLC/DBA SIPN'NIP MARKET", "Hamilton (D.B.A. Loren's)"]) {
      assert.equal(looksLikeLegalName(name), true, name);
    }
    for (const name of ["Zinc Cafe", "Lincoln Market", "Kava Corporate Lounge", "Allcorp's Deli", "Ra Shop – Slidell"]) assert.equal(looksLikeLegalName(name), false, name);
  });
});

describe("rows matched to a company that is not listed", () => {
  const match = (title: string, name: string) => ({ row: { index: 0, title, address: "" }, company: { id: "1", name, street: "", city: "", state: "", zip: "", listed: false } });

  it("are removed only when the name fits too", () => {
    assert.equal(unlistedAction(match("Kava House", "Kava House – Tampa, FL"), { customer: false, untyped: false }), "remove");
    assert.equal(unlistedAction(match("SODO KAVA", "Fast Eddie's Smoke Shop"), { customer: false, untyped: false }), "different store");
    assert.equal(unlistedAction(match("SODO KAVA", "Fast Eddie's Smoke Shop"), { customer: true, untyped: false }), "keep");
  });

  it("are reviewed, not removed, when HubSpot gives no Type and ARK no customer type", () => {
    assert.equal(unlistedAction(match("Kava House", "Kava House – Tampa, FL"), { customer: false, untyped: true }), "no type");
    assert.equal(unlistedAction(match("SODO KAVA", "Fast Eddie's Smoke Shop"), { customer: false, untyped: true }), "different store");
  });

  it("match on house number, street word, name and state when a ZIP is missing, not across ZIP areas", () => {
    const company = { id: "9", name: "Ra Shop #9 – Lafayette", street: "1905 NW Evangeline Thruway", city: "Lafayette", state: "Louisiana", zip: "", listed: true };
    const row = (address: string) => [{ index: 0, title: "Ra Shop 9", address }];
    assert.equal(compareLocator(row("1905 NW Evangeline Trwy, Lafayette, LA 70501"), [company]).matches[0]?.by, "near street");
    assert.equal(compareLocator(row("1905 Evangeline Rd, Shreveport, LA 71101"), [{ ...company, zip: "70501" }]).matches.length, 0);
  });
});

describe("possible matches", () => {
  const company = (id: string, name: string, street: string, city: string, zip: string) => ({ id, name, street, city, state: "CA", zip, listed: true });
  const row = (title: string, address: string) => ({ index: 7, title, address });

  it("pair a leftover row with a company at the same number and ZIP, or the same number, state and street", () => {
    const found = possibleMatches([row("Wild Side Smoke Shop", "10670-a Balboa Blvd Granada Hills CA 91344")], [company("1", "Purple Haze", "10670 Balboa Blvd Ste A", "Granada Hills", "91344")]);
    assert.equal(found.get(7)?.id, "1");
    const noCity = possibleMatches([row("Chevron Los Angeles", "307 N La Brea Ave, Los Angeles, CA 90036")], [company("2", "Chevron - La Brea", "307 N. La Brea", "", "")]);
    assert.equal(noCity.get(7)?.id, "2");
  });

  it("leave stores alone that share only a house number", () => {
    const found = possibleMatches([row("Circus Liquor", "301 Monterey Road, South Pasadena, CA 91030")], [company("3", "Ocean Heart Liquor", "301 17th St", "Huntington Beach", "92648")]);
    assert.equal(found.size, 0);
  });
});
