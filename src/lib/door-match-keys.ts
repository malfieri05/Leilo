import { stableId } from "@/lib/sources/fields";

export function normalizeDoorLabel(value: string) {
  let out = value.toLowerCase().replace(/\r/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  out = out.replace(/\s+#?\d+\s*$/, "").trim();
  return out;
}

export function normalizeDoorAddress(value: string) {
  return value
    .toLowerCase()
    .replace(/\r/g, "")
    .replace(/\b(suite|ste|unit|untie|#)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function doorMatchKey(name: string, address: string) {
  const street = normalizeDoorAddress(address);
  const label = normalizeDoorLabel(name);
  return stableId([label, street].filter(Boolean));
}