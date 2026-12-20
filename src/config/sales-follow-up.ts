/**
 * Thresholds for the Sales follow-up alerts. Edit the numbers here. The alerts only report; they never write to
 * HubSpot. The owner shown on each row is the HubSpot company owner.
 *
 * "Contact" counts logged notes, calls, emails and meetings on the account or any of its locations.
 * "Outreach" counts calls, emails and meetings only (a note is not outreach).
 */
export const SALES_FOLLOW_UP = {
  /** Key accounts with no logged contact for this many days. */
  keyAccountNoContactDays: 30,
  /** At-risk accounts with no outreach for this many days. */
  atRiskNoOutreachDays: 14,
  /** An account is new when its first order is within this many days. */
  newAccountWindowDays: 30,
  /** A HubSpot task is overdue once its due date is more than this many days past. */
  overdueTaskGraceDays: 0,
  contactTypes: ["note", "call", "email", "meeting"] as const,
  outreachTypes: ["call", "email", "meeting"] as const,
};
