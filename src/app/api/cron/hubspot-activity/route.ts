import { syncActivity } from "@/lib/activity/sync";
import { ensureSchema, getSql, publicError } from "@/lib/db";
import { clearSalesReports } from "@/lib/sales-cache";
import { warmAfterSync } from "@/lib/sales-warm";
import { cronAuthorization } from "@/lib/sources/cron-auth";

export const maxDuration = 300;

/** Read-only copy of the last 12 months of HubSpot activity and up to three contacts per company. */
export async function GET(request: Request) {
  const auth = cronAuthorization(request);
  if (auth === "missing") return Response.json({ ok: false, message: "CRON_SECRET is not set." }, { status: 503 });
  if (auth === "denied") return Response.json({ ok: false, message: "Invalid cron secret." }, { status: 401 });
  const startedAt = Date.now();
  if (!getSql()) return Response.json({ ok: false, message: "DATABASE_URL is not set." }, { status: 503 });
  try {
    await ensureSchema();
    const result = await syncActivity();
    return Response.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, message: publicError(error) }, { status: 500 });
  } finally {
    clearSalesReports();
    warmAfterSync(startedAt);
  }
}
