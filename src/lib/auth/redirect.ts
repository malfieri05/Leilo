export function safeNextPath(value: string | string[] | undefined, fallback = "/sales") {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  if (raw.startsWith("/login")) return fallback;
  return raw;
}
