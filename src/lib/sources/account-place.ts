/** Best-effort city and state from synced account address + region. */
export function accountCityState(
  address: string | null | undefined,
  region: string | null | undefined,
): { city: string | null; state: string | null } {
  const state = stateFromRegion(region) ?? stateFromAddressTail(address);
  const city = cityFromAddress(address, state);
  return { city, state };
}

function stateFromRegion(region: string | null | undefined) {
  const trimmed = region?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{2}$/.test(trimmed)) return trimmed;
  return null;
}

function stateFromAddressTail(address: string | null | undefined) {
  if (!address) return null;
  const tail = address.split(",").pop()?.trim() ?? "";
  const match = tail.match(/\b([A-Z]{2})\b/);
  return match?.[1] ?? null;
}

function cityFromAddress(address: string | null | undefined, state: string | null) {
  if (!address) return null;
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2] || null;
  if (parts.length === 2) {
    const second = parts[1];
    if (state && second.toUpperCase().startsWith(state)) return parts[0];
    return parts[0];
  }
  return null;
}