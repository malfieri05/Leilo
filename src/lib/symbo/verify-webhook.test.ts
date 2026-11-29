import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { verifySymboWebhookSignature } from "@/lib/symbo/verify-webhook";

test("verifySymboWebhookSignature accepts a valid HMAC", () => {
  const secret = "test-secret";
  const body = '{"id":"evt_1","description":"call:completed"}';
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifySymboWebhookSignature(body, signature, secret), true);
  assert.equal(verifySymboWebhookSignature(body, "bad", secret), false);
});