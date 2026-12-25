"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";
import { ensureSchema, getSql, leiloOrganizationId, publicError } from "@/lib/db";
import { publishAfterManualSync } from "@/lib/sales-warm";
import { saveOldOrderChoice } from "@/lib/sources/old-order-duplicates";
import { rebuildReadModels } from "@/lib/sources/rebuild-read-models";

/** Keep or Exclude on a possible duplicate old order. Changes ARK only, never HubSpot. Admins, since it moves totals. */
export async function chooseOldOrderAction(externalId: string, choice: string): Promise<{ ok: boolean; message: string }> {
  const actor = await requireAdmin();
  if ("error" in actor) return { ok: false, message: actor.error };
  if (choice !== "keep" && choice !== "exclude") return { ok: false, message: "Choose Keep or Exclude." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const saved = await saveOldOrderChoice(sql, organizationId, { externalId: String(externalId), choice, by: actor.email });
    if (!saved) return { ok: false, message: "That order is no longer on the list. Reload the page." };
    // The order has changed, so the pages get new numbers even if a summary table has to wait for the next sync.
    const rebuilt = await rebuildReadModels(sql, organizationId).then(() => true, () => false);
    await publishAfterManualSync();
    refresh();
    if (!rebuilt) return { ok: false, message: "Your choice is saved. Some totals will catch up at the next sync." };
    return { ok: true, message: choice === "keep" ? "Kept. It now counts in every total." : "Excluded. It counts in no total." };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}
