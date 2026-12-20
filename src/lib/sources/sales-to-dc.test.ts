import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { salesToDcIdentity } from "@/lib/sources/sales-to-dc";

describe("salesToDcIdentity", () => {
  it("maps KEHE ship-to cities onto DC names", () => {
    assert.deepEqual(salesToDcIdentity("KEHE", "Stockton"), { id: "33", label: "Stockton, CA-33" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Goodyear"), { id: "14", label: "Phoenix, AZ-14" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Hialeah"), { id: "31", label: "Miami, FL-31" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Elkton"), { id: "01", label: "St. Augustine, FL-01" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Ellettsville"), { id: "16", label: "Bloomington, IN-16" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Douglasvil"), { id: "55", label: "Douglasville, GA-55" });
    assert.deepEqual(salesToDcIdentity("KEHE", "Chino"), { id: "41", label: "Chino, CA-41" });
  });

  it("keeps an unmatched UNFI city as its own DC", () => {
    assert.deepEqual(salesToDcIdentity("UNFI", "Lincoln"), { id: "lincoln", label: "Lincoln" });
    assert.deepEqual(salesToDcIdentity("UNFI", ""), { id: "unknown-dc", label: "Unknown DC" });
  });
});
