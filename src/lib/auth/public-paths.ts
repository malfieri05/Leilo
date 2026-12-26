/** Paths that work without a signed-in, invited person. Each API route here checks its own secret or session. */
export const PUBLIC_PATHS = [
  "/login",
  "/api/auth",
  "/api/webhooks",
  "/api/cron",
  "/api/data-issues",
  "/LeiloW1.png",
  "/LeiloW2.png",
  "/LeiloW1.webp",
  "/LeiloW2.webp",
];

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
