import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_PASS_COOKIE, ACCESS_PASS_TTL_MS, accessPassCookie, readAccessPass, signAccessPass } from "@/lib/auth/access-pass";
import { accessFor, normalizedEmail } from "@/lib/auth/invited";
import { NOT_INVITED, markFailedReturn } from "@/lib/auth/login-error";
import { PUBLIC_PATHS, isPublicPath } from "@/lib/auth/public-paths";
import { auth, cookieSecret, emailFromSessionCookie } from "@/lib/auth/server";
import { NEON_SESSION_COOKIES, NEON_SESSION_DATA_COOKIE } from "@/lib/auth/session-cookie";

const handle = auth.middleware({ loginUrl: "/login", publicRoutes: PUBLIC_PATHS });

export async function proxy(request: NextRequest) {
  const response = await handle(request);
  const location = response.headers.get("location");
  if (!location || response.status < 300 || response.status >= 400) {
    if (isPublicPath(request.nextUrl.pathname)) return response;
    return (await refuseUninvited(request, response)) ?? response;
  }

  const url = new URL(location, request.url);
  if (url.pathname !== "/login" || url.searchParams.has("next")) return response;

  const next = markFailedReturn(url, new URL(request.url));
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return response;

  url.searchParams.set("next", next);
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

/**
 * Null when the signed-in person is on the invite list. Otherwise the response that turns them away.
 * A valid access pass skips the database; after a lookup the pass is renewed for a few minutes.
 */
async function refuseUninvited(request: NextRequest, response: NextResponse) {
  let invited: boolean;
  try {
    const email = await signedInEmail(request, response);
    const now = Date.now();
    if (email && readAccessPass(request.cookies.get(ACCESS_PASS_COOKIE)?.value, email, cookieSecret(), now)) return null;
    const access = email ? await accessFor(email) : null;
    invited = access?.invited === true;
    if (email && access?.invited) {
      // Ends when this server's copy of the answer does, so a removal takes effect within 5 minutes, not 5 plus 5.
      const pass = { email: normalizedEmail(email), admin: access.admin, until: access.until ?? now + ACCESS_PASS_TTL_MS };
      response.cookies.set(accessPassCookie(signAccessPass(pass, cookieSecret())));
    }
  } catch (error) {
    console.error("Invite check failed:", error instanceof Error ? error.name : "unknown error");
    return new NextResponse("Access could not be checked. Try again in a minute.", { status: 503 });
  }
  if (invited) return null;

  const refusal = request.nextUrl.pathname.startsWith("/api/")
    ? NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    : NextResponse.redirect(new URL(`/login?error=${NOT_INVITED}`, request.url));
  for (const name of [...NEON_SESSION_COOKIES, ACCESS_PASS_COOKIE]) {
    refusal.cookies.set({ name, value: "", path: "/", maxAge: 0, secure: true, httpOnly: true, sameSite: "lax" });
  }
  return refusal;
}

/** The middleware may have just issued a newer session cookie, so read that one first. */
async function signedInEmail(request: NextRequest, response: NextResponse) {
  const prefix = `${NEON_SESSION_DATA_COOKIE}=`;
  const issued = response.headers.getSetCookie().find((cookie) => cookie.startsWith(prefix));
  const email =
    emailFromSessionCookie(issued?.slice(prefix.length).split(";")[0]) ??
    emailFromSessionCookie(request.cookies.get(NEON_SESSION_DATA_COOKIE)?.value);
  if (email) return email;
  const { data } = await auth.getSession();
  return data?.user?.email ?? null;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
