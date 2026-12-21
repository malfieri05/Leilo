import { MY_ACCOUNTS_ADMINS } from "@/config/sales-reps";
import { readOwners } from "@/lib/activity/hubspot-read";
import { getSessionUser } from "@/lib/auth/server";
import type { RepAccess } from "@/lib/reps/model";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";

export type RepViewer = RepAccess & {
  /** Why there is no personal book, for the note on the page. */
  reason: "no-owner" | "owners-unavailable" | null;
};

/** The HubSpot owner whose email matches the signed-in email. Read-only. */
export async function currentRep(): Promise<RepViewer> {
  const user = await getSessionUser();
  const token = hubspotAccessToken();
  const owners = user && token ? await readOwners(token).catch(() => []) : [];
  const owner = user ? owners.find((entry) => entry.email === user.email.toLowerCase()) : undefined;
  if (!owner) return { me: null, admin: false, reason: user && !owners.length ? "owners-unavailable" : "no-owner" };
  return { me: owner.name, admin: MY_ACCOUNTS_ADMINS.includes(owner.name), reason: null };
}
