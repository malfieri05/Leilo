import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, leiloOrganizationId } from "@/lib/db";
import type { HiddenRecord } from "@/lib/reps/hidden";
import { readHidden, type Run } from "@/lib/reps/hidden-store";

/** The signed-in person and a way to query, or null when nobody is signed in or there is no database. */
export async function hiddenDb(): Promise<{ run: Run; email: string } | null> {
  const user = await getSessionUser();
  const sql = getSql();
  if (!user || !sql) return null;
  await ensureSchema();
  return {
    email: normalizedEmail(user.email),
    run: (text, params) => sql.query(text, params ?? []) as Promise<Record<string, unknown>[]>,
  };
}

/** What the signed-in person has hidden. Read live, never cached. Null when it could not be read. */
export async function loadHidden(today: string): Promise<HiddenRecord[] | null> {
  try {
    const ready = await hiddenDb();
    if (!ready) return [];
    const sql = getSql();
    return sql ? await readHidden(ready.run, ready.email, today, await leiloOrganizationId(sql)) : [];
  } catch (error) {
    console.error("My Accounts hidden list could not be read:", error instanceof Error ? error.message : error);
    return null;
  }
}
