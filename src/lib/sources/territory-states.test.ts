import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countyMatchKey, parseDistributorTerritory, statesFromTerritory } from "@/lib/dsd/territory-states";

describe("territory state parser", () => {
  it("reads state codes and names from prose", () => {
    const states = statesFromTerritory(
      "GA: statewide, all counties. Industry Type: excludes Kava Bars. MT counties: Glacier.",
      null,
    );
    assert.ok(states.includes("GA"));
    assert.ok(states.includes("MT"));
  });

  it("falls back to home region", () => {
    assert.deepEqual(statesFromTerritory("", "CO"), ["CO"]);
  });

  it("shades a state for statewide or all counties", () => {
    const parsed = parseDistributorTerritory("GA: statewide, all counties. MA and RI: all counties.");
    assert.deepEqual(parsed.states, ["GA", "MA", "RI"]);
    assert.deepEqual(parsed.counties, []);
  });

  it("stops a county list at the agreement note", () => {
    const parsed = parseDistributorTerritory(
      "Montana counties: Yellowstone, Madison (per signed Briggs agreement, June 2024)",
    );
    assert.deepEqual(
      parsed.counties.map((county) => county.name),
      ["Yellowstone", "Madison"],
    );
  });

  it("shades named counties and not the whole state or the home state", () => {
    const parsed = parseDistributorTerritory("CA counties: Los Angeles, Orange. CA: San Diego County.");
    assert.deepEqual(parsed.states, []);
    assert.deepEqual(
      parsed.counties.map((county) => `${county.state}:${county.name}`),
      ["CA:Los Angeles", "CA:Orange", "CA:San Diego"],
    );
  });

  it("reads a greater-city area without shading the state in that sentence", () => {
    assert.equal(parseDistributorTerritory("Greater Minneapolis Area").metros[0]?.place, "Minneapolis");
    const parsed = parseDistributorTerritory("LA: Greater New Orleans area.");
    assert.equal(parsed.metros[0]?.place, "New Orleans");
    assert.deepEqual(parsed.states, []);
    const vegas = parseDistributorTerritory("Greater Las Vegas, NV area");
    assert.equal(vegas.metros[0]?.place, "Las Vegas");
    assert.equal(vegas.metros[0]?.hint, "Las Vegas, NV");
    assert.deepEqual(vegas.states, []);
    const twinCities = parseDistributorTerritory("Great Minneapolis/St. Paul MN Area");
    assert.equal(twinCities.metros[0]?.place, "Minneapolis");
    assert.deepEqual(twinCities.states, []);
  });

  it("reads parenthetical counties and leaves a city list unshaded", () => {
    const counties = parseDistributorTerritory("Long Island, NY (Nassau and Suffolk Counties)");
    assert.deepEqual(counties.states, []);
    assert.deepEqual(
      counties.counties.map((county) => county.name),
      ["Nassau", "Suffolk"],
    );
    const frontRange = parseDistributorTerritory(
      "Colorado Front Range: Fort Collins, Boulder, and Denver metro",
    );
    assert.deepEqual(frontRange.states, []);
    assert.deepEqual(frontRange.counties, []);
  });

  it("shades all of a named state", () => {
    assert.deepEqual(parseDistributorTerritory("All of NJ").states, ["NJ"]);
  });

  it("shades Hawaii when the territory is all Hawaiian Islands", () => {
    assert.deepEqual(parseDistributorTerritory("All Hawaiian Islands, semi-exclusive").states, ["HI"]);
  });

  it("matches a county name with or without a period", () => {
    assert.equal(countyMatchKey("MO", "St. Louis"), countyMatchKey("MO", "St Louis"));
  });
});