/** My Accounts settings. Change them here, not in the code. */

/**
 * People who can open any rep's book on My Accounts, by their HubSpot owner name. Everyone else sees their own.
 * Someone who signs in without a HubSpot owner sees the all-reps view.
 */
export const MY_ACCOUNTS_ADMINS: readonly string[] = ["Weston Porter"];

/** Activities logged counts this many days back from today. */
export const REP_ACTIVITY_DAYS = 30;

/** An account needs contact once this many days pass with no logged note, call, email or meeting. */
export const REP_NO_CONTACT_DAYS = 60;
