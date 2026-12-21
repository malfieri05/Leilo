/**
 * Keeps a page's open drawer or local filters for the browser's Back and Forward buttons. Filters that live in the
 * URL already come back on their own; this is for state that does not (an open drill-down drawer, a map search).
 * A view is saved for the exact URL it was open on and comes back only when the user returns with Back or Forward,
 * not on a reload or a new visit.
 */

const PREFIX = "ark:view:";
/** A Back or Forward this recent, to this same URL, means the page now mounting was reached that way. */
const POP_WINDOW_MS = 30_000;

/** The last Back or Forward: inside the app (popstate) or a whole page load the browser marks as back_forward. */
let lastPop: { at: number; url: string } | null = null;
if (typeof window !== "undefined") {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (entry?.type === "back_forward") lastPop = { at: Date.now(), url: currentUrl() };
  window.addEventListener("popstate", () => {
    lastPop = { at: Date.now(), url: currentUrl() };
  });
}

function currentUrl() {
  return `${window.location.pathname}${window.location.search}`;
}

function storageKey(name: string) {
  return `${PREFIX}${name}:${currentUrl()}`;
}

/** Saves `value` for this URL, or clears it when null. */
export function saveView<T>(name: string, value: T | null) {
  if (typeof window === "undefined") return;
  try {
    if (value == null) window.sessionStorage.removeItem(storageKey(name));
    else window.sessionStorage.setItem(storageKey(name), JSON.stringify(value));
  } catch {
    // Storage full or blocked: the view just does not come back.
  }
}

/** The view saved for this URL, when the user came back to it with Back or Forward. */
export function restoredView<T>(name: string): T | null {
  if (typeof window === "undefined" || !lastPop) return null;
  if (lastPop.url !== currentUrl() || Date.now() - lastPop.at > POP_WINDOW_MS) return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(name));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
