import { one, type SearchInput } from "@/lib/directory/params";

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
