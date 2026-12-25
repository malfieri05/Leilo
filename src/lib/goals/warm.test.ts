import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { yearEndSaveDay } from "@/lib/goals/warm";

describe("year-end customer count", () => {
  it("is saved on Dec 31 in Chicago, and only then", () => {
    // 00:30 Dec 31 in Chicago is still Dec 30 in Los Angeles: saved.
    assert.equal(yearEndSaveDay(new Date("2026-12-31T06:30:00Z"), 2027), "2026-12-31");
    assert.equal(yearEndSaveDay(new Date("2026-12-31T20:00:00Z"), 2027), "2026-12-31");
    // 23:30 Dec 30 in Chicago: not yet.
    assert.equal(yearEndSaveDay(new Date("2026-12-31T05:30:00Z"), 2027), null);
    // 00:30 Jan 1 in Chicago (still Dec 31 in Los Angeles): too late.
    assert.equal(yearEndSaveDay(new Date("2027-01-01T06:30:00Z"), 2027), null);
    assert.equal(yearEndSaveDay(new Date("2027-12-31T18:00:00Z"), 2027), null);
  });
});
