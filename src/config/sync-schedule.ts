/**
 * When Vercel runs the HubSpot sync, as UTC hours. The badge turns amber when one of these is missed.
 * The real schedule is in vercel.json. A test fails if the two do not match.
 */
export const HUBSPOT_SYNC_HOURS_UTC: readonly number[] = [1, 11, 17, 21];
