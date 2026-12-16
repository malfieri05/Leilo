import { cookies } from "next/headers";
import { connection } from "next/server";
import { createNeonAuth } from "@neon/auth/next/server";
import {
  NEON_SESSION_DATA_COOKIE,
  SESSION_DATA_TTL_SECONDS,
  isCookieMutationError,
  sessionUserFromAuthUser,
  sessionUserFromSignedCookie,
} from "@/lib/auth/session-cookie";
import { isInvitedEmail } from "@/lib/auth/invited";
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
    // Live OAuth returns from neonauth.* (cross-site). Lax cookies never come back; localhost does not hit that hop.
    sameSite: process.env.VERCEL_ENV === "production" ? "none" : "lax",
  },
});

async function readSessionUser(): Promise<SessionUser | null> {
  if (!authConfigured()) return null;
  const cached = await cachedSessionUser();
  if (cached) return cached;
  try {
    const { data } = await auth.getSession();
    return sessionUserFromAuthUser(data?.user);
  } catch (error) {
    if (!isCookieMutationError(error)) throw error;
  }
  try {
    const { data } = await auth.getSession({ query: { disableCookieCache: "true" } });
    return sessionUserFromAuthUser(data?.user);
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const result = await resolveSession();
  return result.status === "ok" ? result.user : null;
}

/** Invited session, Google session that is not invited, or signed out. */
export async function resolveSession(): Promise<
  { status: "ok"; user: SessionUser } | { status: "denied" } | { status: "anon" }
> {
  const user = await readSessionUser();
  if (!user) return { status: "anon" };
  if (!(await isInvitedEmail(user.email))) return { status: "denied" };
  return { status: "ok", user };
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

export async function requireAdmin(): Promise<{ user: SessionUser } | { error: string }> {
  const session = await requireSessionUser();
  if ("error" in session) return session;
  if (session.user.role !== "admin") return { error: "Admin only." };
  return session;
}

type AuthCall<T> = Promise<{ data: T | null; error: { message: string; code?: string } | null }>;

export type ListedAuthUser = {
  id: string;
  email: string;
  name: string;
  role?: unknown;
  banned?: boolean | null;
};

type AdminCalls = {
  createUser(body: { email: string; name: string; role: "user" }): AuthCall<{ user: { id: string } }>;
  listUsers(args: {
    query: {
      limit?: number;
      sortBy?: string;
      sortDirection?: "asc" | "desc";
      filterField?: string;
      filterOperator?: "eq";
      filterValue?: string;
    };
  }): AuthCall<{ users?: ListedAuthUser[] }>;
  banUser(body: { userId: string; banReason?: string }): AuthCall<unknown>;
  unbanUser(body: { userId: string }): AuthCall<unknown>;
};

/** Runtime proxy includes admin and magic link. The published server type drops both. */
export const adminAuth = auth as typeof auth & {
  admin: AdminCalls;
  signIn: typeof auth.signIn & {
    magicLink(body: { email: string; callbackURL: string }): AuthCall<{ status: boolean }>;
  };
};
