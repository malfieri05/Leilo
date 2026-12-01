import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/auth/types";

export const GUEST_COOKIE_NAME = "leilo_guest";

export const GUEST_SESSION_USER: SessionUser = {
  name: "Guest",
  email: "guest@local",
  imageUrl: null,
};

export function hasGuestCookie(cookieStore: { get: (name: string) => { value: string } | undefined }) {
  return cookieStore.get(GUEST_COOKIE_NAME)?.value === "1";
}

export function isGuestRequest(request: NextRequest) {
  return hasGuestCookie(request.cookies);
}

export async function getGuestSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return hasGuestCookie(store) ? GUEST_SESSION_USER : null;
}

export const guestCookieOptions = {
  name: GUEST_COOKIE_NAME,
  value: "1" as const,
  path: "/" as const,
  httpOnly: true,
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 7,
  secure: process.env.NODE_ENV === "production",
};