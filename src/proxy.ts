import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

const handle = auth.middleware({
  loginUrl: "/login",
  publicRoutes: ["/login", "/api/webhooks", "/LeiloW1.png", "/LeiloW2.png"],
});

export async function proxy(request: NextRequest) {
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
