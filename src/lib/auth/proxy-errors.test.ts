import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { loginErrorMessage } from "@/lib/auth/login-error";

const secret = "test-secret-that-is-at-least-32-characters";
let proxy: (request: NextRequest) => Promise<Response>;

/** The signed session cache Neon Auth sets after Google, for a made-up person. */
function sessionCookie(email: string) {
  const now = Math.floor(Date.now() / 1000);
  const times = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    iat: now,
    exp: now + 600,
    sub: "u1",
    user: { id: "u1", email, name: "Test", emailVerified: true, ...times },
    session: { id: "s1", userId: "u1", token: "t", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), ...times },
  })}`;
  const data = `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
  return `__Secure-neon-auth.session_token=t; __Secure-neon-auth.local.session_data=${data}`;
}

describe("proxy sends people to the sign-in page with the reason", () => {
  before(async () => {
    // No database and no real auth server: nobody is invited, and nothing leaves this machine.
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    process.env.NEON_AUTH_BASE_URL = "http://127.0.0.1:9/auth";
    process.env.NEON_AUTH_COOKIE_SECRET = secret;
    ({ proxy } = await import("@/proxy"));
  });

  it("signed in with Google but not invited: signed out, with the invite message", async () => {
    const request = new NextRequest("http://localhost:3001/sales", { headers: { cookie: sessionCookie("stranger@example.com") } });
    const response = await proxy(request);
    const location = new URL(response.headers.get("location") ?? "", request.url);
    assert.equal(location.pathname, "/login");
    assert.match(loginErrorMessage(location.searchParams.getAll("error")) ?? "", /isn't invited to ARK/);
    const cleared = response.headers.getSetCookie().filter((cookie) => /Max-Age=0/i.test(cookie)).join();
    assert.match(cleared, /neon-auth\.session_token=;/);
  });

  it("back from Google without a session: an error, not a silent sign-in page", async () => {
    const response = await proxy(new NextRequest("http://localhost:3001/sales?neon_auth_session_verifier=used"));
    const location = new URL(response.headers.get("location") ?? "", "http://localhost:3001");
    assert.equal(location.pathname, "/login");
    assert.match(loginErrorMessage(location.searchParams.getAll("error")) ?? "", /session_not_created/);
    assert.equal(location.searchParams.get("next"), "/sales");
  });

  it("an ordinary signed-out visit shows no error", async () => {
    const response = await proxy(new NextRequest("http://localhost:3001/sales"));
    const location = new URL(response.headers.get("location") ?? "", "http://localhost:3001");
    assert.equal(location.searchParams.has("error"), false);
    assert.equal(location.searchParams.get("next"), "/sales");
  });
});
