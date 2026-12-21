import { logWarm, warmSalesViews } from "@/lib/sales-warm";
import { cronAuthorization } from "@/lib/sources/cron-auth";

export const maxDuration = 300;

/**
 * Runs every 2 minutes. Reads one small saved marker and stops, without touching the database, unless the views are not
 * loaded: after a deploy, a manual sync or import, a new day, or a sync that ran out of time.
 */
export async function GET(request: Request) {
  const auth = cronAuthorization(request);
  if (auth === "missing") return Response.json({ ok: false, message: "CRON_SECRET is not set." }, { status: 503 });
  if (auth === "denied") return Response.json({ ok: false, message: "Invalid cron secret." }, { status: 401 });
  const result = await warmSalesViews(Date.now());
  logWarm("by the check", result);
  return Response.json(result ?? { ok: true, message: "Already loaded." });
}
