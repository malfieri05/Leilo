import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isInvitedEmail } from "@/lib/auth/invited";
import { isPublicPath } from "@/lib/auth/public-paths";

describe("invite list", () => {
  it("rejects an email that is not on the list, every time", async () => {
    const none = async () => false;
    assert.equal(await isInvitedEmail("stranger@example.com", none, 0), false);
    assert.equal(await isInvitedEmail("stranger@example.com", none, 1), false);
    assert.equal(await isInvitedEmail("  ", async () => true, 0), false);
  });

  it("ignores case and spaces", async () => {
    const seen: string[] = [];
    const lookup = async (email: string) => {
      seen.push(email);
      return email === "casey@example.com";
    };
    assert.equal(await isInvitedEmail(" Casey@Example.com ", lookup, 0), true);
    assert.deepEqual(seen, ["casey@example.com"]);
  });

  it("checks the list again after a minute, so a removed person loses access", async () => {
    let listed = true;
    const lookup = async () => listed;
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 0), true);
    listed = false;
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 59_000), true);
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 61_000), false);
  });

  it("lets a lookup failure through as an error, never as access", async () => {
    const broken = async () => {
      throw new Error("database down");
    };
    await assert.rejects(isInvitedEmail("outage@example.com", broken, 0));
  });
});

describe("public paths", () => {
  it("keeps pages and the chat API behind sign-in", () => {
    for (const path of ["/", "/sales", "/accounts/1", "/api/chat", "/login-help", "/api/authors"]) {
      assert.equal(isPublicPath(path), false, path);
    }
  });

  it("leaves sign-in, webhooks and crons reachable", () => {
    for (const path of ["/login", "/api/auth/get-session", "/api/webhooks/symbo", "/api/cron/hubspot", "/api/data-issues"]) {
      assert.equal(isPublicPath(path), true, path);
    }
  });
});
