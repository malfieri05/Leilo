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
  if (typeof window === "undefined") return null;
  const fromBookmark = takePending<T>(name);
  if (fromBookmark !== undefined) return fromBookmark;
  if (!lastPop) return null;
  if (lastPop.url !== currentUrl() || Date.now() - lastPop.at > POP_WINDOW_MS) return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(name));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Every view saved for the current URL, by name: what a bookmark keeps besides the link. */
export function currentViews(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (typeof window === "undefined") return out;
  const suffix = `:${currentUrl()}`;
  try {
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);
      if (!key?.startsWith(PREFIX) || !key.endsWith(suffix)) continue;
      const name = key.slice(PREFIX.length, key.length - suffix.length);
      const raw = window.sessionStorage.getItem(key);
      if (name && raw) out[name] = JSON.parse(raw);
    }
  } catch {
    // Storage blocked: the bookmark keeps only the link.
  }
  return out;
}

/** Views a bookmark is opening with. The new page renders before the address bar changes, so these are not tied to a URL. */
let pending: { at: number; views: Record<string, unknown> } | null = null;
const PENDING_MS = 10_000;

function takePending<T>(name: string): T | null | undefined {
  if (!pending || Date.now() - pending.at > PENDING_MS || !(name in pending.views)) return undefined;
  const value = pending.views[name] as T;
  delete pending.views[name];
  if (Object.keys(pending.views).length === 0) pending = null;
  return value;
}

/**
 * Hands a bookmark's saved views to the page it opens: each view's component picks its own up once, when it mounts
 * within a few seconds. Call just before navigating. An empty object clears any earlier hand-off.
 */
export function restoreViewsFor(views: Record<string, unknown>) {
  pending = Object.keys(views).length ? { at: Date.now(), views: { ...views } } : null;
}
