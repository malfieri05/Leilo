import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatTicketPriority, openDurationLabel, pipelineKindFromLabel } from "@/lib/sources/hubspot-tickets";

describe("hubspot ticket helpers", () => {
  it("maps pipeline labels to dtc and b2b", () => {
    assert.equal(pipelineKindFromLabel("DTC Support"), "dtc");
    assert.equal(pipelineKindFromLabel("B2B Support"), "b2b");
    assert.equal(pipelineKindFromLabel("BTB Support"), "b2b");
    assert.equal(pipelineKindFromLabel("Wholesale"), null);
  });

  it("normalizes ticket priority labels", () => {
    assert.equal(formatTicketPriority("HIGH"), "High");
    assert.equal(formatTicketPriority("medium"), "Medium");
    assert.equal(formatTicketPriority(null), null);
  });

  it("formats open duration in hours and years", () => {
    const now = new Date("2026-11-30T18:00:00.000Z");
    const twoHoursAgo = new Date("2026-11-30T16:00:00.000Z").toISOString();
    assert.equal(openDurationLabel(twoHoursAgo, null, now), "Open for 2 hours");
    const threeYearsAgo = new Date("2023-08-01T00:00:00.000Z").toISOString();
    assert.match(openDurationLabel(threeYearsAgo, null, now), /year/);
  });
});