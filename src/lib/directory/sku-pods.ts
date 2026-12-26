import { ACTIVE_STATUS, CAN_PRODUCT_TYPE, FORMAT_LABELS, FORMAT_ORDER, POD_TYPES, PRODUCT_PODS, VARIETY_FORMAT } from "@/config/sku-pods";

/** One Master SKU row of the crosswalk sheet, with the sheet's POD columns. */
export type CrosswalkSkuInput = {
  masterSku: string;
  productType: string;
  format: string;
  podFlavors: string[];
  podType: string;
  status: string;
};

/**
 * What one Master SKU counts as, from the sheet's own POD flavors, POD type and Status. Stored with the crosswalk.
 * - podFlavors / podType: flavors one order credits, as Can or Kava powder ("Drink mix" on the sheet) PODs. Retired packs keep theirs.
 * - format: shown under the POD count, for active SKUs that credit flavors ("Single cans", "4-packs", "Classic Variety").
 * - otherType: product type for active SKUs with no flavors that are not cans (powder, extract, flakes, shots ...).
 * - unreportedCans: active cans with no flavors, such as "Assorted – Flavor Not Reported (DSD)".
 * - upsell: an active format that can be suggested under "Not carried".
 */
export type SkuRole = {
  podFlavors: string[];
  podType: string | null;
  format: string | null;
  otherType: string | null;
  unreportedCans: boolean;
  upsell: boolean;
};

export function skuRole(sku: CrosswalkSkuInput): SkuRole {
  const active = sku.status.trim().toLowerCase() === ACTIVE_STATUS.toLowerCase();
  const podType = podTypeOf(sku.podType);
  const podFlavors = podType ? sku.podFlavors : [];
  const credits = podFlavors.length > 0;
  const format = active && credits ? (sku.format === VARIETY_FORMAT ? sku.masterSku : (FORMAT_LABELS[sku.format] ?? sku.format)) : null;
  return {
    podFlavors,
    podType: credits ? podType : null,
    format: format || null,
    otherType: active && !credits && sku.productType !== CAN_PRODUCT_TYPE ? sku.productType || "Other" : null,
    unreportedCans: active && !credits && sku.productType === CAN_PRODUCT_TYPE,
    upsell: Boolean(format),
  };
}

function podTypeOf(value: string) {
  const text = value.trim().toLowerCase();
  return Object.values(POD_TYPES).find((type) => type.toLowerCase() === text) ?? null;
}

/** "Raspberry Hibiscus; Blackberry Orange" → two flavors. */
export function splitPodFlavors(text: string): string[] {
  return [...new Set(text.split(";").map((flavor) => flavor.trim()).filter(Boolean))];
}

export function sortFormats(formats: string[]) {
  const rank = (label: string) => (FORMAT_ORDER.includes(label) ? FORMAT_ORDER.indexOf(label) : FORMAT_ORDER.length);
  return [...new Set(formats)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/**
 * The crosswalk key for a stored line name. Must match `lineNameKey` in sku-crosswalk.ts. `order_lines.line_name_key` is
 * this expression saved by Postgres on every insert and update (a generated column, see schema.ts), so queries join on
 * the column instead of cleaning about 112,000 names on every run. The column is added only once (`IF NOT EXISTS`): if this
 * expression ever changes, add a schema statement that drops and re-adds `line_name_key`, or the column keeps the old rule.
 */
export function lineKeySql(column: string) {
  return `lower(regexp_replace(btrim(${column}), '\\s+', ' ', 'g'))`;
}

/**
 * Paid line items with what they count as, one row per credited flavor (or one row with no flavor).
 * Ingest stores a variety pack split into flavor lines that keep the pack's line name, so a split line credits the one
 * flavor its stored SKU names, when the pack contains it. A pack stored as one line credits all of the pack's flavors,
 * its revenue shared between them. `first` marks one row per stored line, for formats and other products.
 * Lines with no line name, a name missing from the crosswalk, a $0 amount, or a sample line type count for nothing here
 * (revenue is unaffected). `orders` must have order_id and the columns listed in `keep`. `units` adds the units sold
 * (cans, sticks or bags), shared between a pack's flavors like its revenue, and 0 when the crosswalk has no unit count.
 */
export function podLineSql(input: { orders: string; orgSlot: string; keep: string[]; where?: string; units?: boolean }) {
  const keep = input.keep.map((column) => `p.${column}`).join(", ");
  return `SELECT ${keep}, l.line_pipeline AS pipeline, r.master_sku, r.product_type, r.format_label, r.other_type, r.unreported_cans,
         r.pod_type, fx.flavor, (fx.n IS NULL OR fx.n = 1) AS first,
         CASE WHEN fx.flavor IS NULL THEN l.revenue ELSE l.revenue / GREATEST(fx.shares, 1) END AS revenue${
           input.units
             ? `,
         CASE WHEN fx.flavor IS NULL THEN COALESCE(l.quantity, 0) ELSE COALESCE(l.quantity, 0)::numeric / GREATEST(fx.shares, 1) END AS units`
             : ""
         }
    FROM ${input.orders} p
    JOIN order_lines l ON l.order_id = p.order_id
    JOIN sku_crosswalk_lines cl ON cl.organization_id = ${input.orgSlot} AND cl.pipeline = l.line_pipeline
     AND cl.name_key = l.line_name_key
    JOIN sku_crosswalk_skus r ON r.organization_id = ${input.orgSlot} AND r.master_sku = cl.master_sku
    LEFT JOIN sku_crosswalk_skus rs ON rs.organization_id = ${input.orgSlot} AND rs.master_sku = btrim(l.sku)
     AND cardinality(rs.pod_flavors) = 1
    LEFT JOIN LATERAL (
      SELECT u.flavor, u.n, cardinality(c.credited) AS shares
      FROM (SELECT CASE
                     WHEN cardinality(r.pod_flavors) <= 1 THEN r.pod_flavors
                     WHEN rs.master_sku IS NULL THEN r.pod_flavors
                     WHEN rs.pod_flavors[1] = ANY (r.pod_flavors) THEN ARRAY[rs.pod_flavors[1]]
                     ELSE ARRAY[]::text[]
                   END AS credited) c
      CROSS JOIN LATERAL unnest(c.credited) WITH ORDINALITY AS u(flavor, n)
    ) fx ON true
   WHERE COALESCE(l.revenue, 0) > 0
     AND cl.line_type NOT ILIKE 'sample%'
     ${input.where ? `AND ${input.where}` : ""}`;
}

/**
 * Items a target can carry, keyed `flavor:<name>`, `format:<label>` or `other:<master sku>`, from pod lines in `from`.
 * Flavor items are grouped "Can flavors" or "Kava powder flavors". Columns: kind, item, grp, revenue, ship_date + `extra`.
 */
export function podItemsSql(from: string, extra: string[] = []) {
  const cols = extra.length ? `, ${extra.join(", ")}` : "";
  return `SELECT 'flavor' AS kind, flavor AS item, ${flavorGroupSql("pod_type")} AS grp, revenue, ship_date${cols}
      FROM ${from} WHERE flavor IS NOT NULL
    UNION ALL
    SELECT 'format', format_label, 'Formats', revenue, ship_date${cols} FROM ${from} WHERE format_label IS NOT NULL AND first
    UNION ALL
    SELECT 'other', master_sku, other_type, revenue, ship_date${cols} FROM ${from} WHERE other_type IS NOT NULL AND first
    UNION ALL
    SELECT 'other', master_sku, '${UNREPORTED_GROUP}', revenue, ship_date${cols} FROM ${from} WHERE unreported_cans AND first`;
}

/** How many distinct flavors of a POD type the Active crosswalk rows list (6 can, 3 Kava powder today). */
export function podTotalSql(orgSlot: string, type: string) {
  return `(SELECT COUNT(DISTINCT f)::int FROM sku_crosswalk_skus s CROSS JOIN LATERAL unnest(s.pod_flavors) f
    WHERE s.organization_id = ${orgSlot} AND s.status = '${ACTIVE_STATUS}' AND s.pod_type = '${type}')`;
}

export const CAN_FLAVORS_GROUP = "Can flavors";
/** Products panel group for active cans whose flavor was not reported (no PODs). */
export const UNREPORTED_GROUP = "Cans, flavor not reported";
export const MIX_FLAVORS_GROUP = "Kava powder flavors";

function flavorGroupSql(column: string) {
  return `(CASE WHEN ${column} = '${POD_TYPES.drinkMix}' THEN '${MIX_FLAVORS_GROUP}' ELSE '${CAN_FLAVORS_GROUP}' END)`;
}

/**
 * Per-target POD counts from pod lines: can_pods, mix_pods (Kava powder), extract_pods, flakes_pods, formats, others and
 * unreported (cans, flavor unknown). Extract and flakes count the target's locations (`locColumn`) that bought that
 * product type: 0 or 1 for a location, the number of its locations for an account or distributor.
 */
export function podCountsSql(column = "", locColumn = "loc_id") {
  const p = column ? `${column}.` : "";
  return `COUNT(DISTINCT ${p}flavor) FILTER (WHERE ${p}pod_type = '${POD_TYPES.can}')::int AS can_pods,
           COUNT(DISTINCT ${p}flavor) FILTER (WHERE ${p}pod_type = '${POD_TYPES.drinkMix}')::int AS mix_pods,
           ${productPodSql(`${p}${locColumn}`, `${p}product_type`, PRODUCT_PODS.extract)} AS extract_pods,
           ${productPodSql(`${p}${locColumn}`, `${p}product_type`, PRODUCT_PODS.flakes)} AS flakes_pods,
           ARRAY_AGG(DISTINCT ${p}format_label) FILTER (WHERE ${p}format_label IS NOT NULL) AS formats,
           ARRAY_AGG(DISTINCT ${p}other_type) FILTER (WHERE ${p}other_type IS NOT NULL) AS others,
           COALESCE(BOOL_OR(${p}unreported_cans), false) AS unreported`;
}

/** Locations (distinct `loc`) with a pod line of this crosswalk Product Type. */
export function productPodSql(loc: string, productType: string, type: string) {
  return `COUNT(DISTINCT ${loc}) FILTER (WHERE ${productType} = '${type}')::int`;
}

export function itemKey(kind: string, item: string) {
  return `${kind}:${item}`;
}
