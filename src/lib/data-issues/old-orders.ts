import { requireAdmin } from "@/lib/auth/admin";
import { ensureSchema, getSql, leiloOrganizationId, publicError } from "@/lib/db";
import { listOldOrderDuplicates, type OldOrderDuplicate } from "@/lib/sources/old-order-duplicates";

export type OldOrderDuplicatesResult =
  | { ok: true; rows: OldOrderDuplicate[]; canChoose: boolean }
  | { ok: false; message: string };

/** Rows of the "Possible duplicate old orders" section. Read live, not cached: it changes when someone chooses. */
export async function loadOldOrderDuplicates(): Promise<OldOrderDuplicatesResult> {
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    const [rows, admin] = await Promise.all([listOldOrderDuplicates(sql, await leiloOrganizationId(sql)), requireAdmin()]);
    return { ok: true, rows, canChoose: !("error" in admin) };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}
