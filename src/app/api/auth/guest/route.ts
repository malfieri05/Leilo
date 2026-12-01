import { NextResponse, type NextRequest } from "next/server";
import { guestCookieOptions, GUEST_COOKIE_NAME } from "@/lib/auth/guest";
import { safeNextPath } from "@/lib/auth/redirect";

export async function GET(request: NextRequest) {
  const next = safeNextPath(request.nextUrl.searchParams.get("next") ?? undefined);
  const response = NextResponse.redirect(new URL(next, request.url));
  response.cookies.set(guestCookieOptions);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: GUEST_COOKIE_NAME,
    value: "",
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return response;
}