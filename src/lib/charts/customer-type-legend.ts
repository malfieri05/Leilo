/** Customer type over time: which series start hidden, and how a person's legend choices are kept in their browser. */

export const CUSTOMER_TYPE_LEGEND_KEY = "leilo-customer-type-hidden";

/** Lifetime locations dwarfs the other lines, so it starts hidden. */
export const DEFAULT_HIDDEN_CUSTOMER_TYPES: readonly string[] = ["lifetime"];

/** Hidden series ids from storage. Nothing stored, or anything unreadable, gives the default. */
export function readHiddenCustomerTypes(stored: string | null): Set<string> {
  if (stored == null) return new Set(DEFAULT_HIDDEN_CUSTOMER_TYPES);
  try {
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) return new Set(parsed);
  } catch {
    // Falls through to the default.
  }
  return new Set(DEFAULT_HIDDEN_CUSTOMER_TYPES);
}

export function writeHiddenCustomerTypes(hidden: Set<string>) {
  return JSON.stringify([...hidden].sort());
}

/** Shows a hidden series or hides a shown one. */
export function toggleHidden(hidden: Set<string>, id: string) {
  const next = new Set(hidden);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
