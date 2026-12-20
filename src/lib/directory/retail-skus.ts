/**
 * Retail SKUs for the Accounts, Locations and Distributors pages.
 *
 * The SKU info catalog (`sku_catalog`, category "RTD cans") is the only list of retail SKUs: one per flavor and
 * format, "<flavor> – 12-can case" and "<flavor> – 4-pack". HubSpot order lines carry a product name, not a catalog
 * code, so each line name is matched to a catalog flavor and a format:
 *   - "4-pack" anywhere in the name is the 4-pack SKU ("DSD – Lime Margarita 12oz Can (4-pack case)").
 *   - "Single Can" or "12oz" is the 12-can case SKU, whose unit is the single 12 oz can.
 * Lines that name no catalog flavor or format (drink mix sticks, kava extract, kava flakes, bulk or sample items,
 * "Assorted – Flavor Not Reported") have no retail SKU, so they are left out of SKU counts and "Not carried" lists.
 * Revenue is unchanged: only the SKU lists and counts use this.
 */

/** Line names that are never a retail SKU, even if they name a flavor. */
export const NON_RETAIL_LINE_PATTERN = "(kava extract|kava flakes|bulk|sample|flavor not reported)";
const FOUR_PACK_PATTERN = "4[- ]?pack";
const CASE_PATTERN = "(single can|12 ?oz)";

export const RETAIL_CATALOG_CATEGORY = "RTD cans";
export const CASE_FORMAT = "12-can case";
export const FOUR_PACK_FORMAT = "4-pack";

/**
 * Two CTEs to add to a WITH list. `orgSlot` is the organization id parameter, usually `$1`.
 * - `retail_catalog (sku, flavor, format, ranking)`: one row per catalog retail SKU. `sku` is the display name.
 * - `retail_sku_map (raw, sku)`: each trimmed order line name that matches a retail SKU.
 * Join lines with `JOIN retail_sku_map rm ON rm.raw = btrim(l.sku)`.
 */
export function retailSkuCtes(orgSlot: string) {
  return `retail_catalog AS (
    SELECT x.flavor || ' – ' || x.format AS sku, x.flavor, x.format, MIN(x.ranking) AS ranking
    FROM (
      SELECT btrim(regexp_replace(substring(c.description FROM position(',' IN c.description) + 1),
                                  '\\s*\\(4-pack\\)\\s*$', '', 'i')) AS flavor,
             CASE WHEN c.description ~* '\\(4-pack\\)' THEN '${FOUR_PACK_FORMAT}' ELSE '${CASE_FORMAT}' END AS format,
             c.ranking
      FROM sku_catalog c
      WHERE c.organization_id = ${orgSlot}
        AND c.category = '${RETAIL_CATALOG_CATEGORY}'
        AND position(',' IN c.description) > 0
    ) x
    WHERE x.flavor <> ''
    GROUP BY x.flavor, x.format
  ),
  retail_sku_map AS (
    SELECT d.raw, m.sku
    FROM (SELECT DISTINCT btrim(sku) AS raw FROM order_lines WHERE NULLIF(btrim(sku), '') IS NOT NULL) d
    CROSS JOIN LATERAL (
      SELECT r.sku
      FROM retail_catalog r
      WHERE d.raw !~* '${NON_RETAIL_LINE_PATTERN}'
        AND d.raw ~* ('\\m' || regexp_replace(r.flavor, '([^[:alnum:] ])', '\\\\\\1', 'g') || '\\M')
        AND r.format = CASE
          WHEN d.raw ~* '${FOUR_PACK_PATTERN}' THEN '${FOUR_PACK_FORMAT}'
          WHEN d.raw ~* '${CASE_PATTERN}' THEN '${CASE_FORMAT}'
        END
      ORDER BY length(r.flavor) DESC
      LIMIT 1
    ) m
  )`;
}
