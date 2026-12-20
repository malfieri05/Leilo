import { NextResponse, type NextRequest } from "next/server";
import { isGuestRequest } from "@/lib/auth/guest";
import { safeNextPath } from "@/lib/auth/redirect";
import { auth } from "@/lib/auth/server";

const handle = auth.middleware({
  loginUrl: "/login",
  publicRoutes: ["/login", "/api/auth/guest", "/api/webhooks", "/api/cron", "/api/data-issues", "/LeiloW1.png", "/LeiloW2.png"],
});

export async function proxy(request: NextRequest) {
  if (isGuestRequest(request)) {
    if (request.nextUrl.pathname === "/login") {
      const next = safeNextPath(request.nextUrl.searchParams.get("next") ?? undefined);
      return NextResponse.redirect(new URL(next, request.url));
    }
    return NextResponse.next();
  }

  const response = await handle(request);
  const location = response.headers.get("location");
  if (!location || response.status < 300 || response.status >= 400) return response;

  const url = new URL(location, request.url);
  if (url.pathname !== "/login" || url.searchParams.has("next")) return response;

  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return response;

  url.searchParams.set("next", next);
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
