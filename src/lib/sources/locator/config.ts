/** ARK Brain: public store locator includes doors with paid orders within this window (all methods). */
export const STORE_LOCATOR_ACTIVE_DAYS_DEFAULT = 180;

export function storeLocatorActiveDays() {
  const raw = process.env.STORE_LOCATOR_ACTIVE_DAYS?.trim();
  const parsed = raw ? Number(raw) : STORE_LOCATOR_ACTIVE_DAYS_DEFAULT;
  if (!Number.isFinite(parsed) || parsed < 1) return STORE_LOCATOR_ACTIVE_DAYS_DEFAULT;
  return Math.round(parsed);
}

export function locatorPublishConfigured() {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && process.env.GOOGLE_SHEET_LOCATOR_ID?.trim(),
  );
}

export function locatorPublishTabHint() {
  return {
    title: process.env.GOOGLE_SHEET_LOCATOR_PUBLISH_TAB?.trim() || "Find Us export",
    gid: null as number | null,
  };
}