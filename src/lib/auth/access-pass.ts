import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A signed note that the invite list was checked. The proxy sets it after one database lookup and then trusts it for
 * ACCESS_PASS_TTL_MS, so ordinary clicks do not query the invite list. Someone removed on Admin > Users can keep
 * access until their note runs out. Admin-only pages and actions never use it: they read the list every time.
 */
export const ACCESS_PASS_COOKIE = "__Secure-ark-access";
export const ACCESS_PASS_TTL_MS = 5 * 60_000;

export type AccessPass = { email: string; admin: boolean; until: number };

export function signAccessPass(pass: AccessPass, secret: string) {
  const body = Buffer.from(JSON.stringify({ e: pass.email, a: pass.admin, u: pass.until })).toString("base64url");
  return `${body}.${mac(body, secret)}`;
}

/** The pass, when it is signed with this secret, belongs to this email and has not run out. Otherwise null. */
export function readAccessPass(value: string | null | undefined, email: string, secret: string, now: number) {
  const [body, signature] = (value ?? "").split(".");
  if (!body || !signature || !secret) return null;
  const expected = Buffer.from(mac(body, secret), "base64url");
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { e?: unknown; a?: unknown; u?: unknown };
    if (typeof parsed.e !== "string" || typeof parsed.u !== "number") return null;
    if (parsed.e !== email.trim().toLowerCase() || parsed.u <= now || parsed.u > now + ACCESS_PASS_TTL_MS) return null;
    return { email: parsed.e, admin: parsed.a === true, until: parsed.u } satisfies AccessPass;
  } catch {
    return null;
  }
}

export function accessPassCookie(value: string) {
  return {
    name: ACCESS_PASS_COOKIE,
    value,
    path: "/",
    maxAge: ACCESS_PASS_TTL_MS / 1000,
    secure: true,
    httpOnly: true,
    sameSite: "lax" as const,
  };
}

function mac(body: string, secret: string) {
  return createHmac("sha256", secret).update(`ark-access:${body}`).digest("base64url");
}
