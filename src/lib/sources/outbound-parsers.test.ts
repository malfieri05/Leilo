import assert from "node:assert/strict";
import test from "node:test";
import { campaignStatsFromPayload } from "@/lib/heyreach/client";
import { heyreachReplyFromPayload } from "@/lib/heyreach/replies";
import { isSymboCallEvent } from "@/lib/symbo/call-metrics";

test("campaign stats sum standard and InMail sends", () => {
  const rows = campaignStatsFromPayload([
    { campaignId: 1, campaignName: "West", messagesSent: 4, inmailMessagesSent: 1 },
  ]);
  assert.equal(rows[0]?.name, "West");
  assert.equal(rows[0]?.messagesSent, 5);
});

test("reply payload reads nested lead and campaign", () => {
  const reply = heyreachReplyFromPayload(
    "evt-1",
    { data: { leadName: "Ada", campaignName: "Q4", message: "Interested" } },
    "2026-11-30T12:00:00.000Z",
  );
  assert.equal(reply.lead, "Ada");
  assert.equal(reply.campaign, "Q4");
  assert.equal(reply.message, "Interested");
});

test("symbo call events match completed and updated", () => {
  assert.equal(isSymboCallEvent("call:completed"), true);
  assert.equal(isSymboCallEvent("action:completed"), false);
});
