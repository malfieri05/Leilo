/** One contact per company: the lowest HubSpot object id. */
export function pickPrimaryContact<T extends { id: string }>(contacts: T[]): T | null {
  if (contacts.length === 0) return null;
  return [...contacts].sort((left, right) => compareHubSpotId(left.id, right.id))[0] ?? null;
}

export function contactFullName(first: string | null | undefined, last: string | null | undefined, email: string | null) {
  const name = [first, last]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
  return name || email || "";
}

function compareHubSpotId(left: string, right: string) {
  const a = Number(left);
  const b = Number(right);
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a - b;
  return left.localeCompare(right);
}
