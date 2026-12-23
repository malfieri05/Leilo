import { cookies } from "next/headers";
import { connection } from "next/server";
import { createNeonAuth } from "@neon/auth/next/server";
import { ACCESS_PASS_COOKIE, readAccessPass } from "@/lib/auth/access-pass";
import { accessFor } from "@/lib/auth/invited";
import {
  NEON_SESSION_DATA_COOKIE,
  SESSION_DATA_TTL_SECONDS,
  isCookieMutationError,
  sessionUserFromAuthUser,
  sessionUserFromSignedCookie,
} from "@/lib/auth/session-cookie";
import type { SessionUser } from "@/lib/auth/types";

export type { SessionUser } from "@/lib/auth/types";

const PLACEHOLDER_SECRET = "local-build-placeholder-secret-32ch";

/** Also signs the access pass, under its own prefix. */
export function cookieSecret() {
  const secret = process.env.NEON_AUTH_COOKIE_SECRET ?? "";
  return secret.length >= 32 ? secret : PLACEHOLDER_SECRET;
}

export function authConfigured() {
  return Boolean(process.env.NEON_AUTH_BASE_URL?.trim() && (process.env.NEON_AUTH_COOKIE_SECRET?.length ?? 0) >= 32);
}

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL?.trim() || "https://auth.invalid.local/neondb/auth",
  cookies: {
    secret: cookieSecret(),
    sessionDataTtl: SESSION_DATA_TTL_SECONDS,
  },
});

/** The signed-in person, or null when signed out or not on the invite list. */
export async function getSessionUser(): Promise<SessionUser | null> {
  return (await getSessionViewer()).user;
}

/**
 * The signed-in person and whether the menu shows admin pages. The proxy's signed access pass answers both without
 * the database; without one, the invite list is read (and kept for a few minutes). Admin pages check again live.
 */
export async function getSessionViewer(): Promise<{ user: SessionUser | null; admin: boolean }> {
  if (!authConfigured()) return { user: null, admin: false };
  const user = (await cachedSessionUser()) ?? (await liveSessionUser());
  if (!user) return { user: null, admin: false };
  const store = await cookies();
  const pass = readAccessPass(store.get(ACCESS_PASS_COOKIE)?.value, user.email, cookieSecret(), Date.now());
  if (pass) return { user, admin: pass.admin };
  const access = await accessFor(user.email);
  return access.invited ? { user, admin: access.admin } : { user: null, admin: false };
}

async function liveSessionUser() {
  try {
    const { data } = await auth.getSession();
    return sessionUserFromAuthUser(data?.user);
  } catch (error) {
    if (!isCookieMutationError(error)) throw error;
    return null;
  }
}

/** Email inside a signed session cookie, or null when the signature or session is not valid. */
export function emailFromSessionCookie(value: string | undefined) {
  return sessionUserFromSignedCookie(value, cookieSecret(), Date.now())?.email ?? null;
}

/** Rewrite the session cache while a Server Action may still set cookies. */
export async function refreshSessionCache() {
  if (!authConfigured()) return;
  try {
    await auth.getSession({ query: { disableCookieCache: "true" } });
  } catch {
    /* The page can still render from the signed session cookie. */
  }
}

async function cachedSessionUser() {
  await connection();
  const store = await cookies();
  return sessionUserFromSignedCookie(store.get(NEON_SESSION_DATA_COOKIE)?.value, cookieSecret(), Date.now());
}

export async function requireSessionUser(): Promise<{ user: SessionUser } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to continue." };
  return { user };
}
