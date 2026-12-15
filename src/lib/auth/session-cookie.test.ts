import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { isCookieMutationError, sessionRole, sessionUserFromSignedCookie } from "@/lib/auth/session-cookie";

const secret = "test-secret-that-is-at-least-32-characters";

function sign(payload: object) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

describe("session cookie fallback", () => {
  it("keeps the user when the cache JWT has expired but the session has not", () => {
    const token = sign({
      exp: Math.floor(Date.now() / 1000) - 60,
      user: { email: "weston@leilo.com", name: "Weston", image: "" },
      session: { expiresAt: "2026-12-04T00:00:00.000Z" },
    });
    const user = sessionUserFromSignedCookie(token, secret, Date.parse("2026-12-03T18:00:00.000Z"));
    assert.equal(user?.email, "weston@leilo.com");
    assert.equal(user?.name, "Weston");
    assert.equal(user?.role, "user");
  });

  it("treats only the two admin emails as admin", () => {
    assert.equal(sessionRole("weston.porter@drinkleilo.com"), "admin");
    assert.equal(sessionRole("malfieri05@gmail.com"), "admin");
    assert.equal(sessionRole("Malfieri05@gmail.com"), "admin");
    assert.equal(sessionRole("weston@leilo.com"), "user");
    const token = sign({
      user: { id: "u1", email: "malfieri05@gmail.com", name: "Michael", role: "user" },
      session: { expiresAt: "2026-12-04T00:00:00.000Z" },
    });
    const user = sessionUserFromSignedCookie(token, secret, Date.parse("2026-12-03T18:00:00.000Z"));
    assert.equal(user?.role, "admin");
    assert.equal(user?.id, "u1");
  });

  it("rejects a bad signature and an ended session", () => {
    const token = sign({
      user: { email: "weston@leilo.com", name: "Weston" },
      session: { expiresAt: "2026-12-01T00:00:00.000Z" },
    });
    assert.equal(sessionUserFromSignedCookie(token, secret, Date.parse("2026-12-03T18:00:00.000Z")), null);
    assert.equal(sessionUserFromSignedCookie(`${token}x`, secret, Date.parse("2026-12-03T18:00:00.000Z")), null);
    assert.equal(isCookieMutationError(new Error("Cookies can only be modified in a Server Action or Route Handler.")), true);
  });
});
