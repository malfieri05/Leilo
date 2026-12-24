/**
 * Saved views ("bookmarks"): a name, the page's path and query string, and any open drawer or map view the page keeps
 * outside the URL (see view-restore.ts). Personal bookmarks belong to one sign-in email and only that person reads or
 * changes them. Team bookmarks show for everyone; only admins add, rename, reorder or delete them.
 */

export type Bookmark = {
  id: string;
  name: string;
  href: string;
  team: boolean;
  position: number;
  /** View-restore entries saved with the link, by view name. Empty when the page had none open. */
  views: Record<string, unknown>;
};

export type BookmarkList = { mine: Bookmark[]; team: Bookmark[] };

export const BOOKMARK_LIMIT = 100;
export const TEAM_BOOKMARK_LIMIT = 50;
export const NAME_MAX = 80;
export const HREF_MAX = 2000;
/** Bytes of saved drawer or map state. A drawer choice is a few hundred bytes; this leaves room and stops abuse. */
export const VIEWS_MAX = 16_000;

/**
 * The path and query of a page in this app, or null. Takes a path ("/sales?range=q2") or a full URL on any origin
 * and keeps only path, query and hash, so a bookmark can never point off the site.
 */
export function cleanHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > HREF_MAX) return null;
  let url: URL;
  try {
    url = new URL(text, "https://app.invalid");
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const path = url.pathname;
  // "//host" and "/\host" are read as another site by browsers.
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  if (path.startsWith("/api/") || path === "/login" || path.startsWith("/auth")) return null;
  const href = `${path}${url.search}${url.hash}`;
  return href.length > HREF_MAX ? null : href;
}

/** A trimmed name of at most NAME_MAX characters with no control characters, or null when nothing is left. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return [...text].slice(0, NAME_MAX).join("");
}

/** Drawer and map state saved with the link: a plain object of at most VIEWS_MAX bytes as JSON, else empty. */
export function cleanViews(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{1,40}$/i.test(key) || value === undefined) continue;
    out[key] = value;
  }
  try {
    const text = JSON.stringify(out);
    return text.length <= VIEWS_MAX ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Where an old page address goes now, so a bookmark made before a page was renamed still opens with its view. */
export function currentHref(href: string, renamed: readonly { from: string; to: string }[]): string {
  const cut = href.search(/[?#]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const rest = cut < 0 ? "" : href.slice(cut);
  const move = renamed.find((route) => route.from === path);
  return move ? `${move.to}${rest}` : href;
}

/** The ids in their new order, keeping only ids from `current`, each once, then any left out at the end. */
export function reorderIds(current: readonly string[], wanted: readonly unknown[]): string[] {
  const known = new Set(current);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of wanted) {
    if (typeof id !== "string" || !known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  for (const id of current) if (!seen.has(id)) out.push(id);
  return out;
}

/** Moves the item at `from` to `to` (drag and drop, or the up and down buttons). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

/**
 * The bookmark that saves exactly this view, for the star's filled state. With `views` (a star inside an open drawer)
 * the saved drawer must match too; without, a bookmark of the plain page wins over one saved with a drawer open.
 */
export function bookmarkFor(list: BookmarkList, href: string, views?: Record<string, unknown>): Bookmark | null {
  const same = [...list.mine, ...list.team].filter((item) => item.href === href);
  if (views) {
    const want = JSON.stringify(views);
    return same.find((item) => JSON.stringify(item.views) === want) ?? null;
  }
  return same.find((item) => Object.keys(item.views).length === 0) ?? same[0] ?? null;
}

/** "Sales Overview · Q2 2025 · California": the page title plus the period and region the URL picks, as a starting name. */
export function suggestedName(title: string, search: string, labels: { period?: string | null; region?: string | null }): string {
  const bits = [title];
  if (labels.period) bits.push(labels.period);
  if (labels.region) bits.push(labels.region);
  const params = new URLSearchParams(search);
  const q = params.get("q");
  if (q) bits.push(`"${q}"`);
  return cleanName(bits.join(" · ")) ?? title;
}
