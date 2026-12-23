import type { HubSpotOwner } from "@/lib/activity/hubspot-read";
import { storedOwners } from "@/lib/activity/reference";
import { authConfigured, getSessionUser } from "@/lib/auth/server";

export type Writer =
  | { ok: true; owner: HubSpotOwner; owners: HubSpotOwner[] }
  | { ok: false; reason: string };

/** Who may write: a signed-in person whose email matches a HubSpot owner. */
export async function currentWriter(): Promise<Writer> {
  const user = await getSessionUser();
  if (!user || !authConfigured()) {
    return { ok: false, reason: "Sign in with Google to add notes, calls and tasks." };
  }
  // As of the last sync, so opening a page does not call HubSpot.
  const owners = await storedOwners();
  const owner = owners.find((entry) => entry.email === user.email.toLowerCase());
  if (!owner) {
    return {
      ok: false,
      reason: `Your sign-in email (${user.email}) does not match a HubSpot owner, so new items could not be attributed to you.`,
    };
  }
  return { ok: true, owner, owners };
}
