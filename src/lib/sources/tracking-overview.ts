import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { POS_TAG_REGEX, SAMPLE_TAG_REGEX } from "@/lib/sources/revenue-classification";

export type TrackingRow = {
  reference: string;
  destination: string | null;
  carrier: string | null;
  status: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  relevantUntil: string | null;
};

export type SampleOrderRow = {
  reference: string;
  account: string | null;
  shipDate: string | null;
  items: string | null;
  carrier: string | null;
  shipmentStatus: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  relevantUntil: string | null;
};

export type TrackingLane = { rows: TrackingRow[]; total: number };
export type SampleOrdersLane = { rows: SampleOrderRow[]; total: number };

export type TrackingOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      pos: TrackingLane;
      sampleOrders: SampleOrdersLane;
      ltl: TrackingLane;
      shopifySyncedAt: string | null;
      shipstationSyncedAt: string | null;
      sheetsSyncedAt: string | null;
    };

const OPEN = `s.status IS DISTINCT FROM 'voided'
  AND (s.delivered_at IS NULL OR s.relevant_until IS NULL OR s.relevant_until >= CURRENT_DATE)`;

const LTL_B2B_REF = `order_external_id ~* '^#?B-\\d'`;

const ORDER = `CASE WHEN delivered_at IS NULL THEN 0 ELSE 1 END, delivered_at DESC NULLS LAST, reference`;

export async function loadTrackingOverview(): Promise<TrackingOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [pos, sampleOrders, ltl, syncs] = await Promise.all([
      taggedLane(sql, organizationId, POS_TAG_REGEX, SAMPLE_TAG_REGEX),
      sampleOrdersLane(sql, organizationId),
      ltlLane(sql, organizationId),
      syncTimes(sql, organizationId),
    ]);
    return {
      state: "ready",
      pos,
      sampleOrders,
      ltl,
      shopifySyncedAt: syncs.shopify,
      shipstationSyncedAt: syncs.shipstation,
      sheetsSyncedAt: syncs.google_sheets,
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function sampleOrdersLane(sql: Sql, organizationId: string): Promise<SampleOrdersLane> {
  const rows = asRows(
    await sql.query(
      `WITH tagged AS (
         SELECT
           o.id,
           COALESCE(NULLIF(btrim(o.reference), ''), o.external_id) AS reference,
           a.name AS account,
           o.ship_date
         FROM orders o
         LEFT JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND o.source = 'shopify'
           AND o.tags ~* $2
       ),
       line_totals AS (
         SELECT
           l.order_id,
           COALESCE(NULLIF(btrim(l.sku), ''), NULLIF(btrim(l.product_type), ''), 'Item') AS label,
           SUM(COALESCE(l.quantity, 0)) AS quantity
         FROM order_lines l
         WHERE l.order_id IN (SELECT id FROM tagged)
         GROUP BY l.order_id, 2
       ),
       line_summary AS (
         SELECT
           order_id,
           string_agg(
             trim(both ' ' FROM
               label
               || CASE
                    WHEN quantity IS NOT NULL AND quantity <> 0 THEN
                      ' × ' || trim(trailing '.' from trim(trailing '0' from quantity::text))
                    ELSE ''
                  END
             ),
             ', '
             ORDER BY label
           ) AS items
         FROM line_totals
         GROUP BY order_id
       )
       SELECT
         t.reference,
         t.account,
         t.ship_date,
         ls.items,
         ship.carrier,
         ship.status AS shipment_status,
         ship.tracking_number,
         ship.tracking_url,
         ship.relevant_until,
         COUNT(*) OVER ()::int AS total
       FROM tagged t
       LEFT JOIN line_summary ls ON ls.order_id = t.id
       LEFT JOIN LATERAL (
         SELECT s.carrier, s.status, s.tracking_number, s.tracking_url, s.relevant_until
         FROM shipments s
         WHERE s.organization_id = $1
           AND s.source = 'shipstation'
           AND s.status IS DISTINCT FROM 'voided'
           AND (s.delivered_at IS NULL OR s.relevant_until IS NULL OR s.relevant_until >= CURRENT_DATE)
           AND btrim(coalesce(s.order_external_id, '')) <> ''
           AND lower(regexp_replace(btrim(t.reference), '^#+', ''))
             = lower(regexp_replace(btrim(s.order_external_id), '^#+', ''))
         ORDER BY s.delivered_at DESC NULLS LAST, s.updated_at DESC
         LIMIT 1
       ) ship ON true
       WHERE NOT EXISTS (
               SELECT 1
               FROM shipments s_all
               WHERE s_all.organization_id = $1
                 AND s_all.source = 'shipstation'
                 AND s_all.status IS DISTINCT FROM 'voided'
                 AND btrim(coalesce(s_all.order_external_id, '')) <> ''
                 AND lower(regexp_replace(btrim(t.reference), '^#+', ''))
                   = lower(regexp_replace(btrim(s_all.order_external_id), '^#+', ''))
             )
         OR ship.status IS NOT NULL
       ORDER BY t.ship_date DESC NULLS LAST, t.reference DESC
       LIMIT 500`,
      [organizationId, SAMPLE_TAG_REGEX],
    ),
  );
  return {
    total: rows.length === 0 ? 0 : num(rows[0]?.total),
    rows: rows.map((row) => ({
      reference: text(row.reference) || "—",
      account: text(row.account) || null,
      shipDate: dateOnly(row.ship_date),
      items: text(row.items) || null,
      carrier: text(row.carrier) || null,
      shipmentStatus: text(row.shipment_status) || null,
      trackingNumber: text(row.tracking_number) || null,
      trackingUrl: text(row.tracking_url) || null,
      relevantUntil: dateOnly(row.relevant_until),
    })),
  };
}

async function taggedLane(sql: Sql, organizationId: string, include: string, exclude: string): Promise<TrackingLane> {
  const rows = asRows(
    await sql.query(
      `WITH matched AS (
         SELECT
           COALESCE(NULLIF(btrim(o.reference), ''), s.order_external_id, '') AS reference,
           COALESCE(NULLIF(btrim(s.destination), ''), a.name) AS destination,
           s.carrier,
           COALESCE(s.status, 'in_transit') AS status,
           s.tracking_number,
           s.tracking_url,
           s.relevant_until,
           s.delivered_at
         FROM shipments s
         JOIN orders o
           ON o.organization_id = s.organization_id
          AND o.source = 'shopify'
          AND btrim(coalesce(s.order_external_id, '')) <> ''
          AND lower(regexp_replace(btrim(coalesce(o.reference, '')), '^#+', ''))
            = lower(regexp_replace(btrim(s.order_external_id), '^#+', ''))
         LEFT JOIN accounts a ON a.id = o.account_id
         WHERE s.organization_id = $1
           AND s.source = 'shipstation'
           AND ${OPEN}
           AND o.tags ~* $2
           AND ($3 = '' OR NOT (o.tags ~* $3))
       )
       SELECT reference, destination, carrier, status, tracking_number, tracking_url, relevant_until,
              COUNT(*) OVER ()::int AS total
       FROM matched
       ORDER BY ${ORDER}
       LIMIT 50`,
      [organizationId, include, exclude],
    ),
  );
  return lane(rows);
}

async function ltlLane(sql: Sql, organizationId: string): Promise<TrackingLane> {
  const rows = asRows(
    await sql.query(
      `WITH matched AS (
         SELECT
           COALESCE(s.order_external_id, '') AS reference,
           s.destination,
           s.carrier,
           COALESCE(s.status, 'in_transit') AS status,
           s.tracking_number,
           s.tracking_url,
           s.relevant_until,
           s.delivered_at
         FROM shipments s
         WHERE s.organization_id = $1
           AND s.source = 'google_sheets'
           AND ${LTL_B2B_REF}
           AND ${OPEN}
       )
       SELECT reference, destination, carrier, status, tracking_number, tracking_url, relevant_until,
              COUNT(*) OVER ()::int AS total
       FROM matched
       ORDER BY ${ORDER}
       LIMIT 50`,
      [organizationId],
    ),
  );
  return lane(rows);
}

async function syncTimes(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT c.source, MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND r.status = 'ok'
         AND c.source IN ('shopify', 'shipstation', 'google_sheets')
       GROUP BY c.source`,
      [organizationId],
    ),
  );
  const stampFor = (source: string) => stamp(rows.find((row) => text(row.source) === source)?.finished_at);
  return {
    shopify: stampFor("shopify"),
    shipstation: stampFor("shipstation"),
    google_sheets: stampFor("google_sheets"),
  };
}

function lane(rows: Record<string, unknown>[]): TrackingLane {
  return {
    total: rows.length === 0 ? 0 : num(rows[0]?.total),
    rows: rows.map((row) => ({
      reference: text(row.reference) || "—",
      destination: text(row.destination) || null,
      carrier: text(row.carrier) || null,
      status: text(row.status) || "in_transit",
      trackingNumber: text(row.tracking_number) || null,
      trackingUrl: text(row.tracking_url) || null,
      relevantUntil: dateOnly(row.relevant_until),
    })),
  };
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function dateOnly(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value) return value.slice(0, 10);
  return null;
}

function stamp(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return value;
  return null;
}
