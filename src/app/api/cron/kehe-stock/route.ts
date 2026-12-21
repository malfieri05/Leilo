import { revalidatePath } from "next/cache";
import { ensureSchema, getSql, publicError } from "@/lib/db";
import { clearSalesReports } from "@/lib/sales-cache";
import { warmAfterSync } from "@/lib/sales-warm";
import { cronAuthorization } from "@/lib/sources/cron-auth";
import { syncKeheStockStatus } from "@/lib/sources/run";

export const maxDuration = 300;

export async function GET(request: Request) {
  const auth = cronAuthorization(request);
  if (auth === "missing") return Response.json({ ok: false, message: "CRON_SECRET is not set." }, { status: 503 });
  if (auth === "denied") return Response.json({ ok: false, message: "Invalid cron secret." }, { status: 401 });
  const startedAt = Date.now();
  if (!getSql()) return Response.json({ ok: false, message: "DATABASE_URL is not set." }, { status: 503 });
  try {
    await ensureSchema();
    const result = await syncKeheStockStatus();
    if (result?.ok) {
      revalidatePath("/fill-inventory");
    }
    if (!result) {
      return Response.json(
        {
          ok: false,
          message:
            "KEHE stock Drive folder or Google Sheet is not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON and share the stock Drive folder.",
        },
        { status: 503 },
      );
    }
    return Response.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, message: publicError(error) }, { status: 500 });
  } finally {
    clearSalesReports();
    warmAfterSync(startedAt);
  }
}
