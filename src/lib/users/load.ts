import { readOwners } from "@/lib/activity/hubspot-read";
import { ensureSchema, getSql, publicError } from "@/lib/db";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { readLog, readPeople, type LogEntry, type Person, type Run } from "@/lib/users/store";

export type OwnerOption = { id: string; name: string; email: string | null };

export async function usersDb(): Promise<Run | null> {
  const sql = getSql();
  if (!sql) return null;
  await ensureSchema();
  return (text, params) => sql.query(text, params as unknown[]);
}

/** For admins only: check requireAdmin first. */
export async function loadUsers(): Promise<
  { state: "ready"; people: Person[]; log: LogEntry[]; owners: OwnerOption[] } | { state: "error"; message: string }
> {
  try {
    const run = await usersDb();
    if (!run) return { state: "error", message: "The database is not connected." };
    const token = hubspotAccessToken();
    const [people, log, owners] = await Promise.all([readPeople(run), readLog(run), token ? readOwners(token).catch(() => []) : []]);
    return {
      state: "ready",
      people,
      log,
      owners: owners.map(({ id, name, email }) => ({ id, name, email })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}
