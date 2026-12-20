import { readOwners, type HubSpotOwner } from "@/lib/activity/hubspot-read";
import { authConfigured, getSessionUser } from "@/lib/auth/server";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";

export type Writer =
  | { ok: true; owner: HubSpotOwner; owners: HubSpotOwner[] }
  | { ok: false; reason: string };

/** Who may write: a signed-in person whose email matches a HubSpot owner. */
export async function currentWriter(): Promise<Writer> {
  const user = await getSessionUser();
  if (!user || !authConfigured()) {
    return { ok: false, reason: "Sign in with Google to add notes, calls and tasks." };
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
