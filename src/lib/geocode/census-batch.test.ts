import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addressHash,
  batchAddressFor,
  buildBatchCsv,
  parseBatchResponse,
  parseCsvLine,
} from "@/lib/geocode/census-batch";

const input = (address: string | null, region: string | null = null, postalCode: string | null = null) => ({
  accountId: "a1",
  address,
  region,
  postalCode,
});

describe("batchAddressFor", () => {
  it("reads street, city, state from a HubSpot address and takes the zip from the zip field", () => {
    assert.deepEqual(batchAddressFor(input("1501 Main St, Dallas, TX", "TX", "75201")), {
      street: "1501 Main St",
      city: "Dallas",
      state: "TX",
      zip: "75201",
    });
  });

  it("reads a Shopify street, city, state, zip address", () => {
    assert.deepEqual(batchAddressFor(input("2242 Wilton Dr, Wilton Manors, FL, 33305", "FL")), {
      street: "2242 Wilton Dr",
      city: "Wilton Manors",
      state: "FL",
      zip: "33305",
    });
  });

  it("leaves the city blank when only a street and state are known", () => {
    assert.deepEqual(batchAddressFor(input("1501 Main St, TX", "TX")), {
      street: "1501 Main St",
      city: "",
      state: "TX",
      zip: "",
    });
  });

  it("returns null when there is no street to look up", () => {
    assert.equal(batchAddressFor(input(null)), null);
    assert.equal(batchAddressFor(input("Palm Desert, California", "California")), null);
    assert.equal(batchAddressFor(input("90210")), null);
    assert.equal(batchAddressFor(input("12 Oak Rd")), null);
  });
});

describe("batch csv", () => {
  it("quotes every field and escapes quotes", () => {
    const csv = buildBatchCsv([{ id: "1", street: '5 "A" St', city: "X, Y", state: "CA", zip: "90001" }]);
    assert.equal(csv, '"1","5 ""A"" St","X, Y","CA","90001"');
  });

  it("parses quoted fields with commas", () => {
    assert.deepEqual(parseCsvLine('"1","5 A St, Dallas, TX, 75201","Match","Exact","5 A ST, DALLAS, TX, 75201","-96.8,32.7","1","L"'), [
      "1",
      "5 A St, Dallas, TX, 75201",
      "Match",
      "Exact",
      "5 A ST, DALLAS, TX, 75201",
      "-96.8,32.7",
      "1",
      "L",
    ]);
  });
});

describe("parseBatchResponse", () => {
  it("maps Match, Tie, and No_Match, and marks Non_Exact as approximate", () => {
    const text = [
      '"1","a","Match","Exact","A, DALLAS, TX","-96.8,32.7","1","L"',
      '"2","b","Match","Non_Exact","B, DALLAS, TX","-96.9,32.8","2","R"',
      '"3","c","Tie"',
      '"4","d","No_Match"',
    ].join("\n");
    const rows = parseBatchResponse(text);
    assert.equal(rows.length, 4);
    assert.deepEqual(rows[0], { id: "1", status: "matched", quality: "exact", matchedAddress: "A, DALLAS, TX", lat: 32.7, lng: -96.8 });
    assert.equal(rows[1].quality, "approximate");
    assert.equal(rows[2].status, "tie");
    assert.equal(rows[3].status, "no_match");
    assert.equal(rows[3].lat, null);
  });
});

describe("addressHash", () => {
  it("is stable across case and spacing, and changes when the address changes", () => {
    const a = addressHash({ street: "1 Main St", city: "Dallas", state: "TX", zip: "75201" });
    assert.equal(a, addressHash({ street: " 1 main st ", city: "DALLAS", state: "tx", zip: "75201" }));
    assert.notEqual(a, addressHash({ street: "2 Main St", city: "Dallas", state: "TX", zip: "75201" }));
    assert.equal(addressHash(null), addressHash(null));
  });
});
