import assert from "node:assert/strict";
import test from "node:test";
import { heyreachWebhookEventId } from "@/lib/heyreach/verify-webhook";

test("heyreachWebhookEventId prefers correlation_id", () => {
  const id = heyreachWebhookEventId({ correlation_id: "abc-123", event_type: "reply" }, "{}");
  assert.equal(id, "abc-123");
});