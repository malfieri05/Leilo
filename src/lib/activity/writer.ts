import { readOwners, type HubSpotOwner } from "@/lib/activity/hubspot-read";
import { GUEST_SESSION_USER } from "@/lib/auth/guest";
import { authConfigured, getSessionUser } from "@/lib/auth/server";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";

export type Writer =
  | { ok: true; owner: HubSpotOwner; owners: HubSpotOwner[] }
  | { ok: false; reason: string };

/** Who may write: a signed-in person whose email matches a HubSpot owner. Guests are read-only. */
export async function currentWriter(): Promise<Writer> {
  const user = await getSessionUser();
  if (!user || user.email === GUEST_SESSION_USER.email || !authConfigured()) {
    return { ok: false, reason: "Sign in with Google to add notes, calls and tasks. Guests are read-only." };
  }
  const token = hubspotAccessToken();
  const owners = token ? await readOwners(token) : [];
  const owner = owners.find((entry) => entry.email === user.email.toLowerCase());
  if (!owner) {
    return {
      ok: false,
      reason: `Your sign-in email (${user.email}) does not match a HubSpot owner, so new items could not be attributed to you.`,
    };
  }
  return { ok: true, owner, owners };
}
