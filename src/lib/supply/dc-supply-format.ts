/** ARK or KEHE weeks as shown: one decimal under 10, whole weeks from 10, "No movement" or "—". */
export function formatDcWeeks(weeks: number | "no-movement" | null) {
  if (weeks === "no-movement") return "No movement";
  if (weeks == null || !Number.isFinite(weeks)) return "—";
  if (weeks >= 10) return `${Math.round(weeks)} wk`;
  return `${(Math.round(weeks * 10) / 10).toFixed(1)} wk`;
}

/** Units a week: one decimal under 100. */
export function formatWeekly(weekly: number | null) {
  if (weekly == null) return "—";
  if (weekly >= 100) return Math.round(weekly).toLocaleString("en-US");
  return (Math.round(weekly * 10) / 10).toFixed(1);
}

/** A signed share, "+12%" or "−8%", or "—". */
export function formatSignedShare(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const percent = Math.round(value * 100);
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

/** "Dec 3" from YYYY-MM-DD. */
export function formatShortDay(day: string | null) {
  if (!day) return "—";
  const date = new Date(`${day}T12:00:00Z`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
