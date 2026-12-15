import { createHmac, timingSafeEqual } from "node:crypto";
import type { SessionRole, SessionUser } from "@/lib/auth/types";

/** Signed session cache Neon Auth stores beside the session token. */
export const NEON_SESSION_DATA_COOKIE = "__Secure-neon-auth.local.session_data";

/** Long enough that a HubSpot sync can finish before this cache expires. */
export const SESSION_DATA_TTL_SECONDS = 60 * 60;

export function isCookieMutationError(error: unknown) {
  return error instanceof Error && error.message.includes("Cookies can only be modified");
}

/** The only emails that may use the Users page. Neon role is set to match. */
const ADMIN_EMAILS = new Set(["weston.porter@drinkleilo.com", "malfieri05@gmail.com"]);

export function sessionRole(email: string): SessionRole {
  return ADMIN_EMAILS.has(email.trim().toLowerCase()) ? "admin" : "user";
}

export function sessionUserFromAuthUser(
  user: { id?: unknown; email?: string | null; name?: string | null; image?: unknown; role?: unknown } | null | undefined,
) {
  const email = user?.email?.trim() ?? "";
  if (!email) return null;
  const image = typeof user?.image === "string" ? user.image.trim() : "";
  return {
    id: typeof user?.id === "string" ? user.id : "",
    name: user?.name?.trim() || email,
    email,
    imageUrl: image || null,
    role: sessionRole(email),
  } satisfies SessionUser;
}

/**
 * Read the signed session cache even after its short JWT expiry.
 * The real session expiry inside the payload still has to be in the future.
 * Used when a Server Component cannot refresh the cookie.
 */
export function sessionUserFromSignedCookie(token: string | null | undefined, secret: string, now: number) {
  const payload = verifyHs256(token ?? "", secret);
  if (!payload) return null;
  const session = payload.session;
  if (!session || typeof session !== "object") return null;
  const expiresAt = Date.parse(String((session as { expiresAt?: unknown }).expiresAt ?? ""));
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  const user = payload.user;
  if (!user || typeof user !== "object") return null;
  return sessionUserFromAuthUser(user as { id?: unknown; email?: string | null; name?: string | null; image?: unknown; role?: unknown });
}

function verifyHs256(token: string, secret: string): Record<string, unknown> | null {
  const [header, body, signature] = token.split(".");
  if (!header || !body || !signature || !secret) return null;
  const expected = createHmac("sha256", secret).update(`${header}.${body}`).digest();
  const actual = decodeBase64Url(signature);
  if (!actual || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function decodeBase64Url(value: string) {
  try {
    return Buffer.from(value, "base64url");
  } catch {
    return null;
  }
}
