import { isUuid, one, type SearchInput } from "@/lib/directory/params";

/**
 * Link to the same directory view with some params changed. A null or empty value removes the param.
 * Paging resets to page 1 unless the patch sets it.
 */
export function directoryHref(
  base: string,
  input: SearchInput,
  patch: Record<string, string | null>,
) {
  const params = new URLSearchParams();
  for (const key of Object.keys(input)) {
    const value = one(input[key]);
    if (value) params.set(key, value);
  }
  if (!("page" in patch)) params.delete("page");
  for (const [key, value] of Object.entries(patch)) {
    if (value == null || value === "") params.delete(key);
    else params.set(key, value);
  }
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/**
 * Page links for HubSpot companies. A location page opens for any company; an account page redirects a store to its
 * parent account; a distributor page opens for any company that shares the distributor's name.
 */
export function accountHref(id: string) {
  return `/accounts/${encodeURIComponent(id)}`;
}

export function locationHref(id: string) {
  return `/locations/${encodeURIComponent(id)}`;
}

export function distributorHref(id: string) {
  return `/distributors/${encodeURIComponent(id)}`;
}

/**
 * Account page for a rollup key from `accountRollupKey` ("id:<uuid>"). A key built from a chain name alone
 * ("chain:<name>") has no company, so it has no page.
 */
export function rollupHref(key: string | null | undefined) {
  if (!key?.startsWith("id:")) return null;
  const id = key.slice(3);
  return isUuid(id) ? accountHref(id) : null;
}

/** Location page for a company id, or null when the id is not a company. */
export function companyLocationHref(id: string | null | undefined) {
  return isUuid(id) ? locationHref(id) : null;
}

/**
 * Page for an id that is either a rollup key ("id:<uuid>", an account) or a company id (a location).
 * `level` "account" sends a company id to its account page instead.
 */
export function entityHref(id: string | null | undefined, level: "account" | "location" = "location") {
  if (!id) return null;
  if (id.startsWith("id:") || id.startsWith("chain:")) return rollupHref(id);
  if (!isUuid(id)) return null;
  return level === "account" ? accountHref(id) : locationHref(id);
}
