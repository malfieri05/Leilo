import {
  CAN_PRODUCT_TYPE,
  FLAVOR_CODES,
  FORMAT_ORDER,
  FORMATS,
  FOUR_PACK_FORMAT,
  NOT_COUNTED_SKUS,
  POD_FLAVORS,
  RETIRED_SKUS,
  SINGLE_CAN_FORMAT,
  UPSELL_OTHER_SKUS,
  VARIETY_FORMATS,
} from "@/config/sku-pods";

/**
 * What one Master SKU from the crosswalk sheet counts as on the directory pages. Stored with the crosswalk at sync.
 * - podFlavors: can flavors it puts on the shelf (a variety pack has several).
 * - format: "Single cans", "4-packs", "Classic Variety" or "Mocktail Variety".
 * - otherType: product type for non-can products (Kava Powders, Kava Extract, ...).
 * - upsell: suggested in "Not carried" when missing (variety packs and the drink-mix sticks in the config).
 */
export type SkuRole = { podFlavors: string[]; format: string | null; otherType: string | null; upsell: boolean };

export function skuRole(sku: { masterSku: string; productType: string; flavor: string; format: string }): SkuRole {
  const none: SkuRole = { podFlavors: [], format: null, otherType: null, upsell: false };
  if (NOT_COUNTED_SKUS.includes(sku.masterSku)) return none;
  if (sku.productType !== CAN_PRODUCT_TYPE) {
    return { ...none, otherType: sku.productType || "Other", upsell: UPSELL_OTHER_SKUS.includes(sku.masterSku) };
  }
  const retired = RETIRED_SKUS.includes(sku.masterSku);
  const variety = VARIETY_FORMATS[sku.masterSku] ?? null;
  const format = retired
    ? null
    : (variety ??
      (sku.format === SINGLE_CAN_FORMAT ? FORMATS.single : sku.format === FOUR_PACK_FORMAT ? FORMATS.fourPack : null));
  return { podFlavors: flavorsOf(sku.flavor), format, otherType: null, upsell: !retired && variety !== null };
}

/** "Pina Colada" → one flavor; "RH / BO / TM" → three; "All six flavors" → six; "Mixed" or "Unknown" → none. */
export function flavorsOf(text: string): string[] {
  const value = text.trim();
  const exact = POD_FLAVORS.find((flavor) => flavor.toLowerCase() === value.toLowerCase());
  if (exact) return [exact];
  if (/^all six flavors$/i.test(value)) return [...POD_FLAVORS];
  const codes = value.split("/").map((code) => code.trim().toUpperCase());
  if (codes.length > 1 && codes.every((code) => FLAVOR_CODES[code])) return codes.map((code) => FLAVOR_CODES[code]);
  return [];
}

export function sortFormats(formats: string[]) {
  return [...new Set(formats)].sort((a, b) => FORMAT_ORDER.indexOf(a) - FORMAT_ORDER.indexOf(b));
}

/** The crosswalk key for a stored line name. Must match `lineNameKey` in sku-crosswalk.ts. */
export function lineKeySql(column: string) {
  return `lower(regexp_replace(btrim(${column}), '\\s+', ' ', 'g'))`;
}

/**
 * Paid line items with what they count as. One row per stored line. A variety pack is stored split into flavor lines
 * (each keeps the pack's line name), so its flavor is the one its stored single-can SKU names. Lines with no line name,
 * a name missing from the crosswalk, a $0 amount, or a sample line type count for nothing here (revenue is unaffected).
 * `orders` must have order_id, and the columns listed in `keep`.
 */
export function podLineSql(input: { orders: string; orgSlot: string; keep: string[]; where?: string }) {
  const keep = input.keep.map((column) => `p.${column}`).join(", ");
  return `SELECT ${keep}, l.revenue, l.line_pipeline AS pipeline, r.master_sku, r.format_label, r.other_type,
         CASE WHEN cardinality(r.pod_flavors) = 1 THEN r.pod_flavors[1]
              WHEN cardinality(r.pod_flavors) > 1 AND rs.pod_flavors[1] = ANY (r.pod_flavors) THEN rs.pod_flavors[1]
         END AS flavor
    FROM ${input.orders} p
    JOIN order_lines l ON l.order_id = p.order_id
    JOIN sku_crosswalk_lines cl ON cl.organization_id = ${input.orgSlot} AND cl.pipeline = l.line_pipeline
     AND cl.name_key = ${lineKeySql("l.line_name")}
    JOIN sku_crosswalk_skus r ON r.organization_id = ${input.orgSlot} AND r.master_sku = cl.master_sku
    LEFT JOIN sku_crosswalk_skus rs ON rs.organization_id = ${input.orgSlot} AND rs.master_sku = btrim(l.sku)
     AND cardinality(rs.pod_flavors) = 1
   WHERE COALESCE(l.revenue, 0) > 0
     AND cl.line_type NOT ILIKE 'sample%'
     ${input.where ? `AND ${input.where}` : ""}`;
}

/**
 * Items a target can carry, keyed `flavor:<name>`, `format:<label>` or `other:<master sku>`, from pod lines in `from`.
 * Columns: kind, item, grp, revenue, ship_date plus the `extra` columns.
 */
export function podItemsSql(from: string, extra: string[] = []) {
  const cols = extra.length ? `, ${extra.join(", ")}` : "";
  return `SELECT 'flavor' AS kind, flavor AS item, 'Flavors' AS grp, revenue, ship_date${cols} FROM ${from} WHERE flavor IS NOT NULL
    UNION ALL
    SELECT 'format', format_label, 'Formats', revenue, ship_date${cols} FROM ${from} WHERE format_label IS NOT NULL
    UNION ALL
    SELECT 'other', master_sku, other_type, revenue, ship_date${cols} FROM ${from} WHERE other_type IS NOT NULL`;
}

export function itemKey(kind: string, item: string) {
  return `${kind}:${item}`;
}
