import { MY_ACCOUNTS_ADMINS } from "@/config/sales-reps";
import { readOwners } from "@/lib/activity/hubspot-read";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { matchRep, type RepGrant, type RepViewer } from "@/lib/reps/model";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";

/** The signed-in person's HubSpot owner, and whether they can open every book. Read-only. */
export async function currentRep(): Promise<RepViewer> {
  const user = await getSessionUser();
  if (!user) return { me: null, admin: false, reason: "no-owner" };
  const token = hubspotAccessToken();
  const [owners, grant] = await Promise.all([token ? readOwners(token).catch(() => []) : [], repGrant(user.email)]);
  return matchRep(user.email, owners, grant, MY_ACCOUNTS_ADMINS);
}

/** Set with scripts/access.mjs. */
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
