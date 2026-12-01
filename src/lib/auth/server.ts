import { createNeonAuth } from "@neon/auth/next/server";
import { getGuestSessionUser } from "@/lib/auth/guest";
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
  },
});

export async function getSessionUser(): Promise<SessionUser | null> {
  if (authConfigured()) {
    const { data } = await auth.getSession();
    const user = data?.user;
    if (user?.email) {
      const image = typeof user.image === "string" ? user.image.trim() : "";
      return {
        name: user.name?.trim() || user.email,
        email: user.email,
        imageUrl: image || null,
      };
    }
  }

  return getGuestSessionUser();
}

export async function requireSessionUser(): Promise<{ user: SessionUser } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to continue." };
  return { user };
}
