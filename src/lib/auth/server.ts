import { cookies } from "next/headers";
import { connection } from "next/server";
import { createNeonAuth } from "@neon/auth/next/server";
import { isInvitedEmail } from "@/lib/auth/invited";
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

function cookieSecret() {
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
  if (!authConfigured()) return null;
  const user = (await cachedSessionUser()) ?? (await liveSessionUser());
  return user && (await isInvitedEmail(user.email)) ? user : null;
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
