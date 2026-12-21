/** What the header's sync badge knows. Times are ISO strings. */
export type SyncStatus = {
  /** Last HubSpot sync that ended without an error. */
  hubspotAt: string | null;
  /** Last time a HubSpot sync got through every record type. One sync can stop partway and carry on in the next. */
  hubspotCompleteAt: string | null;
  /** Set when the newest HubSpot sync failed or never finished. */
  hubspotFailedAt: string | null;
  hubspotError: string | null;
  activityAt: string | null;
  stockAt: string | null;
};

export type SyncLevel = "fresh" | "late" | "stale";

const HOUR = 3_600_000;
export const SYNC_LATE_HOURS = 8;
export const SYNC_STALE_HOURS = 24;
/** A sync can run five minutes at most, so one still marked running after this was cut off. */
export const SYNC_STUCK_MINUTES = 15;

/** Amber over 8 hours, red over 24 hours, when the last sync failed, or when there never was one. */
export function syncLevel(status: Pick<SyncStatus, "hubspotAt" | "hubspotFailedAt">, now: number): SyncLevel {
  const at = status.hubspotAt ? Date.parse(status.hubspotAt) : NaN;
  if (!Number.isFinite(at) || status.hubspotFailedAt) return "stale";
  const age = now - at;
  if (age > SYNC_STALE_HOURS * HOUR) return "stale";
  return age > SYNC_LATE_HOURS * HOUR ? "late" : "fresh";
}

/** The newest run decides whether the last sync failed. */
export function failedRun(
  run: { status: string; startedAt: string; finishedAt: string | null; message: string | null } | null,
  now: number,
): { at: string; message: string } | null {
  if (!run) return null;
  if (run.status === "error") return { at: run.finishedAt ?? run.startedAt, message: run.message || "No reason was saved." };
  if (run.status === "running" && now - Date.parse(run.startedAt) > SYNC_STUCK_MINUTES * 60_000) {
    return { at: run.startedAt, message: "It started but never finished." };
  }
  return null;
}

export function syncAge(at: string | null, now: number, short = false): string {
  const stamp = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(stamp)) return short ? "none" : "never";
  const minutes = Math.max(0, Math.floor((now - stamp) / 60_000));
  if (minutes < 1) return short ? "now" : "just now";
  if (minutes < 60) return short ? `${minutes}m` : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return short ? `${hours}h` : `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return short ? `${days}d` : `${days} days ago`;
}
