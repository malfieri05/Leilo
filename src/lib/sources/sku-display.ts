import type { Sql } from "@/lib/db";

export type SkuDisplayMap = {
  byDigits: Map<string, string>;
  byKeheEsn: Map<string, string>;
};

export async function loadSkuDisplayMap(sql: Sql, organizationId: string): Promise<SkuDisplayMap> {
  const rows = asRows(
    await sql.query(
      `SELECT description, item_number, kehe_esn, unit_upc, case_upc, gtin
       FROM sku_catalog
       WHERE organization_id = $1
         AND btrim(description) <> ''`,
      [organizationId],
    ),
  );
  const byDigits = new Map<string, string>();
  const byKeheEsn = new Map<string, string>();
  for (const row of rows) {
    const name = text(row.description);
    const keys = [
      digitsOnly(text(row.gtin)),
      digitsOnly(text(row.unit_upc)),
      digitsOnly(text(row.case_upc)),
      digitsOnly(text(row.item_number)),
    ].filter(Boolean);
    for (const key of keys) {
      if (!byDigits.has(key)) byDigits.set(key, name);
    }
    const esn = text(row.kehe_esn);
    if (esn && !byKeheEsn.has(esn)) byKeheEsn.set(esn, name);
  }
  return { byDigits, byKeheEsn };
}

export function resolveSkuDisplayName(raw: string, fallbackTitle: string, map: SkuDisplayMap): string {
  const title = fallbackTitle.trim();
  if (title && !looksLikeCode(title)) return title;
  for (const key of skuLookupKeys(raw)) {
    const hit = map.byDigits.get(key);
    if (hit) return hit;
  }
  const trimmed = raw.trim();
  if (trimmed && map.byKeheEsn.has(trimmed)) return map.byKeheEsn.get(trimmed)!;
  if (title) return title;
  return trimmed || "Unknown product";
}

export function skuLookupKeys(raw: string) {
  const keys = new Set<string>();
  const digits = digitsOnly(raw);
  if (digits.length >= 8) keys.add(digits);
  const paren = raw.match(/\((\d{8,})\)/);
  if (paren) keys.add(digitsOnly(paren[1]));
  const words = raw.match(/\b(\d{10,14})\b/g) ?? [];
  for (const word of words) keys.add(digitsOnly(word));
  return [...keys];
}

function looksLikeCode(value: string) {
  const trimmed = value.trim();
  if (/^\d{6,}$/.test(trimmed)) return true;
  if (/^[A-Z]{0,3}\d{4,}$/i.test(trimmed)) return true;
  return false;
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function text(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}