import { NextResponse, type NextRequest } from "next/server";
import { dropUninvitedUser, isInvitedEmail } from "@/lib/auth/invited";
import { safeNextPath } from "@/lib/auth/redirect";
import { NEON_SESSION_DATA_COOKIE, sessionRole, sessionUserFromSignedCookie } from "@/lib/auth/session-cookie";
import { authCookieFromSetCookie, authCookieSameSite } from "@/lib/auth/set-cookie";
import { auth } from "@/lib/auth/server";
import { isAdminNavPath, isHiddenNavPath, isWipNavPath, showWipNav } from "@/lib/nav";

const AUTH_COOKIES = [
  "__Secure-neon-auth.session_token",
  "__Secure-neon-auth.local.session_data",
  "__Secure-neon-auth.session_challenge",
];

const handle = auth.middleware({
  loginUrl: "/login",
  publicRoutes: ["/login", "/api/webhooks", "/api/cron", "/LeiloW1.png", "/LeiloW2.png"],
});

function skipsInviteCheck(pathname: string) {
  return (
    pathname === "/login" ||
    pathname === "/auth/callback" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/webhooks") ||
    pathname.startsWith("/api/cron") ||
    pathname === "/LeiloW1.png" ||
    pathname === "/LeiloW2.png"
  );
}

function apexToWww(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0];
  if (host !== "leilodashboard.com") return null;
  const url = request.nextUrl.clone();
  url.protocol = "https:";
  url.hostname = "www.leilodashboard.com";
  url.port = "";
  const redirect = NextResponse.redirect(url, 308);
  noStore(redirect);
  return redirect;
}

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("CDN-Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Vercel-CDN-Cache-Control", "private, no-store, max-age=0");
}

function clearAuthCookies(response: NextResponse) {
  const sameSite = authCookieSameSite();
  for (const name of AUTH_COOKIES) {
    response.cookies.set({
      name,
      value: "",
      path: "/",
      expires: new Date(0),
      maxAge: 0,
      secure: true,
      httpOnly: true,
      sameSite,
    });
  }
}

/** Proxy drops raw Set-Cookie on a redirect. response.cookies.set is what the browser receives. */
function stickAuthCookies(response: NextResponse) {
  const sameSite = authCookieSameSite();
  for (const header of response.headers.getSetCookie()) {
    const cookie = authCookieFromSetCookie(header, sameSite);
    if (!cookie) continue;
    response.cookies.set(cookie.maxAge === 0 ? { ...cookie, expires: new Date(0) } : cookie);
  }
}

async function sessionEmail(request: NextRequest) {
  const secret = process.env.NEON_AUTH_COOKIE_SECRET ?? "";
  const cached =
    secret.length >= 32
      ? sessionUserFromSignedCookie(request.cookies.get(NEON_SESSION_DATA_COOKIE)?.value, secret, Date.now())
      : null;
  if (cached?.email) return cached.email;
  if (!request.cookies.has("__Secure-neon-auth.session_token")) return null;
  try {
    const { data } = await auth.getSession();
    return data?.user?.email?.trim().toLowerCase() || null;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const canonical = apexToWww(request);
  if (canonical) return canonical;

  // Neon middleware skips OAuth cookie exchange on /login. Send the verifier to /sales.
  if (
    request.nextUrl.pathname === "/login" &&
    request.nextUrl.searchParams.has("neon_auth_session_verifier")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/sales";
    const redirect = NextResponse.redirect(url);
    noStore(redirect);
    return redirect;
  }

  if (request.nextUrl.pathname === "/login") {
    const email = await sessionEmail(request);
    if (email && (await isInvitedEmail(email))) {
      const redirect = NextResponse.redirect(
        new URL(safeNextPath(request.nextUrl.searchParams.get("next") ?? undefined), request.url),
      );
      noStore(redirect);
      return redirect;
    }
  }

  const response = await handle(request);
  noStore(response);
  stickAuthCookies(response);

  if (!skipsInviteCheck(request.nextUrl.pathname)) {
    const email = await sessionEmail(request);
    if (email && !(await isInvitedEmail(email))) {
      try {
        await dropUninvitedUser(email);
      } catch {
        /* Cookie clear still signs them out. */
      }
      const url = new URL("/login", request.url);
      url.searchParams.set("error", "denied");
      const redirect = NextResponse.redirect(url);
      noStore(redirect);
      clearAuthCookies(redirect);
      return redirect;
    }
    if (isHiddenNavPath(request.nextUrl.pathname)) {
      return NextResponse.redirect(new URL("/sales", request.url));
    }
    if (!showWipNav() && isWipNavPath(request.nextUrl.pathname)) {
      return NextResponse.redirect(new URL("/sales", request.url));
    }
    if (email && isAdminNavPath(request.nextUrl.pathname) && sessionRole(email) !== "admin") {
      return NextResponse.redirect(new URL("/sales", request.url));
    }
  }

  const location = response.headers.get("location");
  if (!location || response.status < 300 || response.status >= 400) return response;

  const url = new URL(location, request.url);
  if (url.pathname !== "/login" || url.searchParams.has("next")) return response;

  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return response;

  url.searchParams.set("next", next);
  const redirect = NextResponse.redirect(url);
  noStore(redirect);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
