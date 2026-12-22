import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { sendEmail, emailReady } from "@/lib/users/email";
import { NOT_ADMIN, inviteEmail, inviteMessage, refusal, type AccessChange } from "@/lib/users/rules";

const ann = { email: "ann@example.com", admin: true };
const bo = { email: "bo@example.com", admin: true };
const cy = { email: "cy@example.com", admin: false };
const list = [ann, bo, cy];

const EVERY_CHANGE: AccessChange[] = [
  { kind: "invite" },
  { kind: "remove" },
  { kind: "admin", on: true },
  { kind: "admin", on: false },
  { kind: "owner" },
  { kind: "send" },
];

describe("who can manage users", () => {
  it("refuses every change from someone who is not an admin or not on the list", () => {
    for (const change of EVERY_CHANGE) {
      assert.equal(refusal(cy.email, bo.email, change, list), NOT_ADMIN);
      assert.equal(refusal("stranger@example.com", cy.email, change, list), NOT_ADMIN);
    }
  });

  it("lets an admin invite, remove, and change admin and owner for someone else", () => {
    assert.equal(refusal(ann.email, "new@example.com", { kind: "invite" }, list), null);
    assert.equal(refusal(ann.email, cy.email, { kind: "remove" }, list), null);
    assert.equal(refusal(ann.email, bo.email, { kind: "remove" }, list), null);
    assert.equal(refusal(ann.email, bo.email, { kind: "admin", on: false }, list), null);
    assert.equal(refusal(ann.email, cy.email, { kind: "admin", on: true }, list), null);
    assert.equal(refusal(ann.email, ann.email, { kind: "owner" }, list), null);
  });

  it("never lets an admin remove themselves or turn off their own admin", () => {
    assert.match(refusal(ann.email, ann.email, { kind: "remove" }, list) ?? "", /can't remove yourself/);
    assert.match(refusal(ann.email, ann.email, { kind: "admin", on: false }, list) ?? "", /can't turn off your own admin/);
  });

  it("always leaves at least one admin", () => {
    for (const change of [{ kind: "remove" }, { kind: "admin", on: false }] as const) {
      assert.ok(refusal(ann.email, ann.email, change, [ann, cy]));
      assert.equal(refusal(bo.email, ann.email, change, [ann, { ...bo, admin: false }]), NOT_ADMIN);
    }
  });

  it("says so when the person is already invited or already gone", () => {
    assert.match(refusal(ann.email, cy.email, { kind: "invite" }, list) ?? "", /already invited/);
    assert.match(refusal(ann.email, "gone@example.com", { kind: "remove" }, list) ?? "", /not on the list/);
  });
});

describe("the page and its actions", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "src", "app", "(dashboard)", "admin", "users", path), "utf8");

  it("check for an admin before reading or writing anything", () => {
    const page = read("page.tsx");
    assert.ok(page.indexOf("await requireAdmin()") > 0);
    assert.ok(page.indexOf("await requireAdmin()") < page.indexOf("await loadUsers()"));

    const actions = read("actions.ts");
    const exported = [...actions.matchAll(/export async function \w+\([^)]*\) \{\r?\n\s*(.*)/g)].map((match) => match[1]);
    assert.equal(exported.length, 5);
    for (const first of exported) assert.match(first, /^return change\(/);
    assert.match(actions, /async function change\([\s\S]*?\{\r?\n\s*const actor = await requireAdmin\(\);\r?\n\s*if \("error" in actor\) return/);
  });
});

describe("invites", () => {
  it("accepts one plain address and lower-cases it", () => {
    assert.equal(inviteEmail(" Casey@Example.com "), "casey@example.com");
    for (const bad of ["", "casey", "casey@example", "a@b.com, c@d.com", "Casey <casey@example.com>", "a b@example.com"]) {
      assert.equal(inviteEmail(bad), null, bad);
    }
  });

  it("gives the site link and the email to sign in with", () => {
    const { text } = inviteMessage("casey@example.com");
    assert.match(text, /https:\/\/ark-platform-weston-version\.vercel\.app/);
    assert.match(text, /sign in with Google using this email: casey@example\.com/);
  });
});

describe("invite email", () => {
  const saved = { key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM };
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  afterEach(() => {
    restore("RESEND_API_KEY", saved.key);
    restore("EMAIL_FROM", saved.from);
  });
  const message = { to: "casey@example.com", subject: "Hi", text: "Hello" };

  it("sends nothing until both settings exist", async () => {
    delete process.env.EMAIL_FROM;
    process.env.RESEND_API_KEY = "test";
    assert.equal(emailReady(), false);
    const result = await sendEmail(message, () => assert.fail("must not send"));
    assert.equal(result.ok, false);
  });

  it("sends to that one person, and reports a refusal without the key", async () => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.EMAIL_FROM = "HQ <hq@example.com>";
    let body: { to?: string[]; from?: string } = {};
    const ok = await sendEmail(message, async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return new Response("{}");
    });
    assert.deepEqual([ok.ok, body.to, body.from], [true, ["casey@example.com"], "HQ <hq@example.com>"]);
    const refused = await sendEmail(message, async () => new Response("test-key", { status: 403 }));
    assert.deepEqual(refused, { ok: false, message: "Resend refused the email (403)." });
  });
});
