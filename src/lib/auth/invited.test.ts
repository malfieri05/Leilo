import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACCESS_PASS_TTL_MS, readAccessPass, signAccessPass } from "@/lib/auth/access-pass";
import { accessFor, forgetInvite, isInvitedEmail } from "@/lib/auth/invited";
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

  it("checks the list again after five minutes, so a removed person loses access", async () => {
    let listed = true;
    const lookup = async () => listed;
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 0), true);
    listed = false;
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 299_000), true);
    assert.equal(await isInvitedEmail("removed@example.com", lookup, 301_000), false);
  });

  it("forgets a removed person on this server at once", async () => {
    let listed = true;
    const lookup = async () => listed;
    assert.equal(await isInvitedEmail("gone@example.com", lookup, 0), true);
    listed = false;
    forgetInvite("Gone@example.com");
    assert.equal(await isInvitedEmail("gone@example.com", lookup, 1), false);
  });

  it("keeps the admin flag with the invite, and never caches a no", async () => {
    let calls = 0;
    const lookup = async () => {
      calls += 1;
      return { invited: true, admin: true };
    };
    const until = 5 * 60_000;
    assert.deepEqual(await accessFor("boss@example.com", lookup, 0), { invited: true, admin: true, until });
    // A pass made from the kept answer ends when the answer does, so removal takes effect within 5 minutes.
    assert.deepEqual(await accessFor("boss@example.com", lookup, 1000), { invited: true, admin: true, until });
    assert.equal(calls, 1);
    let asked = 0;
    const no = async () => {
      asked += 1;
      return false;
    };
    await accessFor("nobody@example.com", no, 0);
    await accessFor("nobody@example.com", no, 1);
    assert.equal(asked, 2);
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

describe("access pass", () => {
  const secret = "a-secret-that-is-at-least-32-characters";
  const pass = (until: number, email = "casey@example.com", admin = false) =>
    signAccessPass({ email, admin, until }, secret);

  it("is accepted for its own email until it runs out", () => {
    assert.deepEqual(readAccessPass(pass(1000, "casey@example.com", true), " Casey@Example.com", secret, 0), {
      email: "casey@example.com",
      admin: true,
      until: 1000,
    });
    assert.equal(readAccessPass(pass(1000), "casey@example.com", secret, 1000), null);
  });

  it("is refused for another person, another secret or a changed value", () => {
    assert.equal(readAccessPass(pass(1000), "someone@example.com", secret, 0), null);
    assert.equal(readAccessPass(pass(1000), "casey@example.com", `${secret}-other`, 0), null);
    const [body, signature] = pass(1000, "casey@example.com", false).split(".");
    const admin = Buffer.from(JSON.stringify({ e: "casey@example.com", a: true, u: 1000 })).toString("base64url");
    assert.equal(readAccessPass(`${admin}.${signature}`, "casey@example.com", secret, 0), null);
    assert.equal(readAccessPass(`${body}.`, "casey@example.com", secret, 0), null);
    assert.equal(readAccessPass("", "casey@example.com", secret, 0), null);
    assert.equal(readAccessPass(undefined, "casey@example.com", secret, 0), null);
  });

  it("is refused when it claims to last longer than a pass can", () => {
    assert.equal(readAccessPass(pass(ACCESS_PASS_TTL_MS + 1), "casey@example.com", secret, 0), null);
  });
});
