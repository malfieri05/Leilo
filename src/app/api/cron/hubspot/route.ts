import { revalidatePath, revalidateTag } from "next/cache";
import { ensureSchema, getSql, publicError } from "@/lib/db";
import { cronAuthorization } from "@/lib/sources/cron-auth";
import { runHubSpotConnector } from "@/lib/sources/run";

export const maxDuration = 300;

export async function GET(request: Request) {
  const auth = cronAuthorization(request);
  if (auth === "missing") return Response.json({ ok: false, message: "CRON_SECRET is not set." }, { status: 503 });
  if (auth === "denied") return Response.json({ ok: false, message: "Invalid cron secret." }, { status: 401 });
  if (!getSql()) return Response.json({ ok: false, message: "DATABASE_URL is not set." }, { status: 503 });
  try {
    await ensureSchema();
    const result = await runHubSpotConnector();
    if (result.ok) {
      // Bust Sales Overview health / Active Distributor cards after the daily HubSpot company pull.
      revalidateTag("sales-reports", { expire: 0 });
      revalidatePath("/sales");
      revalidatePath("/map");
      revalidatePath("/accounts");
      revalidatePath("/accounts/enrichment");
    }
    return Response.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, message: publicError(error) }, { status: 500 });
  }
}
