import { handleAuthProxyRequest } from "@neon/auth/server";
import { NextResponse, type NextRequest } from "next/server";
import { dropUninvitedUser, isInvitedEmail } from "@/lib/auth/invited";
import { safeNextPath } from "@/lib/auth/redirect";
import {
  NEON_SESSION_DATA_COOKIE,
  SESSION_DATA_TTL_SECONDS,
  sessionRole,
  sessionUserFromSignedCookie,
} from "@/lib/auth/session-cookie";
import {
  authCookieFromSetCookie,
  authCookieSameSite,
  cookieHeaderForVerifierExchange,
  withParentDomainClears,
} from "@/lib/auth/set-cookie";
import { auth } from "@/lib/auth/server";
import { isAdminNavPath, isHiddenNavPath, isWipNavPath, showWipNav } from "@/lib/nav";

const VERIFIER = "neon_auth_session_verifier";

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

function clearAuthCookies(response: NextResponse, host: string | null) {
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
  expireParentDomain(response, host);
}

function expireParentDomain(response: NextResponse, host: string | null) {
  const joined = withParentDomainClears(response.headers.get("x-middleware-set-cookie"), host);
  if (joined) response.headers.set("x-middleware-set-cookie", joined);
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

function copySetCookies(from: Response, to: NextResponse) {
  const sameSite = authCookieSameSite();
  for (const header of from.headers.getSetCookie()) {
    const cookie = authCookieFromSetCookie(header, sameSite);
    if (!cookie) continue;
    to.cookies.set(cookie.maxAge === 0 ? { ...cookie, expires: new Date(0) } : cookie);
  }
}

function verifierRequest(request: NextRequest) {
  const url = new URL(request.url);
  const verifier = url.searchParams.get(VERIFIER) ?? "";
  url.search = "";
  url.searchParams.set(VERIFIER, verifier);
  const headers = new Headers(request.headers);
  headers.set("cookie", cookieHeaderForVerifierExchange(headers.get("cookie")));
  return new Request(url, { method: "GET", headers });
}

/** Neon skips exchange on /login, and a second hop drops the challenge cookie. Exchange this request. */
async function exchangeVerifier(request: NextRequest) {
  if (!request.nextUrl.searchParams.has(VERIFIER)) return null;
  const host = request.headers.get("host");
  const fail = () => {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.delete(VERIFIER);
    url.searchParams.set("error", "oauth");
    const redirect = NextResponse.redirect(url);
    noStore(redirect);
    expireParentDomain(redirect, host);
    return redirect;
  };
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim() ?? "";
  const secret = process.env.NEON_AUTH_COOKIE_SECRET ?? "";
  if (!baseUrl || secret.length < 32) return fail();
  let upstream: Response;
  try {
    upstream = await handleAuthProxyRequest({
      request: verifierRequest(request),
      path: "get-session",
      baseUrl,
      cookieSecret: secret,
      sessionDataTtl: SESSION_DATA_TTL_SECONDS,
      sameSite: authCookieSameSite(),
    });
  } catch {
    return fail();
  }
  const sameSite = authCookieSameSite();
  const token = upstream.headers
    .getSetCookie()
    .map((header) => authCookieFromSetCookie(header, sameSite))
    .find((cookie) => cookie?.name === "__Secure-neon-auth.session_token");
  if (!upstream.ok || !token || token.maxAge === 0) return fail();
  const dest = request.nextUrl.clone();
  dest.searchParams.delete(VERIFIER);
  if (dest.pathname === "/login") {
    const next = dest.searchParams.get("next");
    dest.pathname = safeNextPath(next ?? undefined);
    dest.searchParams.delete("next");
    dest.searchParams.delete("error");
  }
  const redirect = NextResponse.redirect(dest);
  noStore(redirect);
  copySetCookies(upstream, redirect);
  expireParentDomain(redirect, host);
  return redirect;
}

export async function proxy(request: NextRequest) {
  const canonical = apexToWww(request);
  if (canonical) return canonical;

  const exchanged = await exchangeVerifier(request);
  if (exchanged) return exchanged;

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
      clearAuthCookies(redirect, request.headers.get("host"));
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
