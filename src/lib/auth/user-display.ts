export function firstNameFromSession(name: string, email: string) {
  const lead = name.trim().split(/\s+/).filter(Boolean)[0];
  if (lead && !lead.includes("@")) return lead;
  const local = email.split("@")[0]?.split(/[._-]+/).filter(Boolean)[0] ?? "there";
  return local.charAt(0).toUpperCase() + local.slice(1);
}

export function initialsFromName(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    const part = parts[0];
    return part.slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";
  return `${first}${last}`.toUpperCase();
}