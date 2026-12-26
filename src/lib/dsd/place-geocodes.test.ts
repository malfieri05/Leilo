import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { metroQuery } from "@/lib/dsd/place-geocodes";

test("metroQuery uses the partner's own city when the metro is that city, else the metro hint", () => {
  assert.equal(metroQuery({ place: "St. Louis", hint: "St. Louis, MO" }, "St Louis", "MO"), "St Louis, MO, USA");
  assert.equal(metroQuery({ place: "Denver", hint: "Denver, CO" }, "Boulder", "CO"), "Denver, CO, USA");
  assert.equal(metroQuery({ place: "Denver", hint: "Denver, CO" }, null, "CO"), "Denver, CO, USA");
});

test("the DSD map and distributor pages read stored map points and never call a geocoder while loading", () => {
  for (const file of ["src/lib/dsd-territory-map.ts", "src/lib/directory/distributors.ts"]) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /nominatim|geocoding\.geo\.census\.gov|geocodeHubSpotPin|\bfetch\(/, file);
  }
});
