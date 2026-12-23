import { storedOwners } from "@/lib/activity/reference";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { matchRep, type RepGrant, type RepViewer } from "@/lib/reps/model";

/** The signed-in person's HubSpot owner, and whether they can open every book. Read-only. */
export async function currentRep(): Promise<RepViewer> {
  const user = await getSessionUser();
  if (!user) return { me: null, admin: false, reason: "no-owner" };
  // Owners as of the last sync, so My Accounts never calls HubSpot while loading.
  const [owners, grant] = await Promise.all([storedOwners().catch(() => []), repGrant(user.email)]);
  return matchRep(user.email, owners, grant);
}

/** Set on Admin > Users. */
async function repGrant(email: string): Promise<RepGrant> {
  const sql = getSql();
  if (!sql) return { admin: false, ownerId: null };
  await ensureSchema();
  const rows = await sql`
    SELECT my_accounts_admin, hubspot_owner_id FROM access_emails WHERE email = ${email.trim().toLowerCase()} LIMIT 1
  `;
  const ownerId = rows[0]?.hubspot_owner_id;
  return { admin: rows[0]?.my_accounts_admin === true, ownerId: typeof ownerId === "string" ? ownerId : null };
}
