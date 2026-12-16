import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authCookieFromSetCookie,
  authCookieSameSite,
  cookieHeaderForVerifierExchange,
  withParentDomainClears,
} from "@/lib/auth/set-cookie";

describe("auth set-cookie", () => {
  it("decodes the token once and forces a host-only secure cookie", () => {
    const header =
      "__Secure-neon-auth.session_token=za%2BEp33; Path=/; Domain=ep-floral-band.neonauth.tech; HttpOnly; Secure; SameSite=Lax; Max-Age=604800";
    const cookie = authCookieFromSetCookie(header, "none");
    assert.equal(cookie?.name, "__Secure-neon-auth.session_token");
    assert.equal(cookie?.value, "za+Ep33");
    assert.equal(cookie?.path, "/");
    assert.equal(cookie?.httpOnly, true);
    assert.equal(cookie?.secure, true);
    assert.equal(cookie?.sameSite, "none");
    assert.equal(cookie?.maxAge, 604800);
    assert.equal("domain" in (cookie ?? {}), false);
  });

  it("keeps a cleared cookie at max-age 0", () => {
    const cookie = authCookieFromSetCookie("__Secure-neon-auth.session_token=; Max-Age=0", "none");
    assert.equal(cookie?.value, "");
    assert.equal(cookie?.maxAge, 0);
  });

  it("keeps the challenge cookie and drops the stored session", () => {
    const header = cookieHeaderForVerifierExchange(
      "__Secure-neon-auth.session_token=old; __Secure-neon-auth.local.session_data=cached; __Secure-neon-auth.session_challenge=abc; __Secure-neon-auth.session_challange=abc",
    );
    assert.equal(
      header,
      "__Secure-neon-auth.session_challenge=abc; __Secure-neon-auth.session_challange=abc",
    );
  });

  it("appends a parent-domain clear the host-only jar cannot represent", () => {
    const joined = withParentDomainClears("__Secure-neon-auth.session_token=new; Path=/", "www.leilodashboard.com");
    assert.match(joined ?? "", /Domain=leilodashboard.com/);
    assert.match(joined ?? "", /session_token=;/);
    assert.equal(withParentDomainClears("token=new", "localhost:3000"), "token=new");
  });

  it("uses SameSite=None only in production", () => {
    assert.equal(authCookieSameSite("production"), "none");
    assert.equal(authCookieSameSite("preview"), "lax");
    assert.equal(authCookieSameSite(undefined), "lax");
  });
});
