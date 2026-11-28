import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { statesFromTerritory } from "@/lib/dsd/territory-states";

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
});