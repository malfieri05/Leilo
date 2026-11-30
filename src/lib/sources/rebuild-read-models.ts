import type { Sql } from "@/lib/db";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { addDays } from "@/lib/sources/sales-overview-model";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedCustomerSql } from "@/lib/sources/direct-model";
import { REVENUE_ORDER_SOURCE } from "@/lib/sources/revenue";

/** Rebuild summary tables from source rows. Source tables are not modified. */
export async function rebuildReadModels(sql: Sql, organizationId: string, today?: string) {
  const day = today ?? new Date().toISOString().slice(0, 10);
  const d90 = addDays(day, -90);
  const d365 = addDays(day, -365);
  await rebuildIndustryLookup(sql, organizationId);
  await rebuildAccountCommerce(sql, organizationId, day, d90, d365);
  await rebuildChannelRollups(sql, organizationId, d90, d365);
}

export async function readModelsReady(sql: Sql, organizationId: string) {
  const rows = await sql`SELECT 1 FROM account_commerce WHERE organization_id = ${organizationId} LIMIT 1`;
  return rows.length > 0;
}

async function rebuildIndustryLookup(sql: Sql, organizationId: string) {
  await sql.query(`DELETE FROM hubspot_industry_lookup WHERE organization_id = $1`, [organizationId]);
  await sql.query(
    `INSERT INTO hubspot_industry_lookup (
       organization_id, name_key, hubspot_external_id, industry_type, customer_type, ordering_method
     )
     SELECT $1, name_key, hubspot_external_id, industry_type, customer_type, ordering_method
     FROM (
       SELECT DISTINCT ON (lower(btrim(name)))
         lower(btrim(name)) AS name_key,
         external_id AS hubspot_external_id,
         NULLIF(btrim(industry_type), '') AS industry_type,
         NULLIF(btrim(customer_type), '') AS customer_type,
         NULLIF(btrim(ordering_method), '') AS ordering_method
       FROM accounts
       WHERE organization_id = $1
         AND source = 'hubspot'
       ORDER BY lower(btrim(name)), (NULLIF(btrim(industry_type), '') IS NULL), updated_at DESC
     ) picked
     WHERE name_key IS NOT NULL AND name_key <> ''`,
    [organizationId],
  );
}

function paidOrderSql(tagParam: string, alias = "o") {
  return `(
    (${alias}.source = 'shopify'
      AND ${alias}.ordering_method = 'Direct'
      AND ${alias}.direction = 'direct'
      AND ${alias}.exclude_from_direct = false
      AND ${alias}.revenue > 0
      AND NOT (COALESCE(${alias}.tags, '') ~* ${tagParam}))
    OR (${channelThroughPredicate("KEHE", alias)})
    OR (${channelThroughPredicate("DSD", alias)})
    OR (${alias}.source = 'unfi' AND ${alias}.direction = 'through' AND ${alias}.revenue > 0)
  )`;
}

async function rebuildAccountCommerce(
  sql: Sql,
  organizationId: string,
  today: string,
  d90: string,
  d365: string,
) {
  const paid = paidOrderSql("$2");
  await sql.query(`DELETE FROM account_commerce WHERE organization_id = $1`, [organizationId]);
  await sql.query(
    `WITH ${hubspotIndustryCte()},
     last_paid AS (
       SELECT o.account_id,
              MAX(o.ship_date) AS last_ship,
              COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= $4::date), 0) AS revenue_90,
              COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= $5::date), 0) AS revenue_365
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${paid}
         ${excludeDistributorAccountSql("a.name")}
       GROUP BY o.account_id
     ),
     prospect_accounts AS (
       SELECT a.id
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         ${excludeDistributorAccountSql("a.name")}
         AND NOT EXISTS (
           SELECT 1 FROM orders o
           WHERE o.account_id = a.id
             AND o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${paid}
         )
         AND (
           (${resolvedCustomerSql()}) ILIKE '%prospect%'
           OR EXISTS (
             SELECT 1 FROM orders s
             WHERE s.account_id = a.id
               AND s.organization_id = $1
               AND s.source = 'shopify'
               AND s.tags ~* $3
           )
         )
     )
     INSERT INTO account_commerce (
       organization_id, account_id, last_ship, is_prospect, revenue_90, revenue_365, rebuilt_at
     )
     SELECT $1, a.id, last_paid.last_ship, (prospect_accounts.id IS NOT NULL),
            COALESCE(last_paid.revenue_90, 0), COALESCE(last_paid.revenue_365, 0), now()
     FROM accounts a
     LEFT JOIN last_paid ON last_paid.account_id = a.id
     LEFT JOIN prospect_accounts ON prospect_accounts.id = a.id
     WHERE a.organization_id = $1
       AND (last_paid.last_ship IS NOT NULL OR prospect_accounts.id IS NOT NULL)
       ${excludeDistributorAccountSql("a.name")}`,
    [organizationId, NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX, d90, d365],
  );
  await sql.query(
    `WITH line_rev AS (
       SELECT o.account_id,
              COALESCE(NULLIF(btrim(l.sku), ''), 'No SKU') AS sku,
              SUM(COALESCE(l.revenue, 0))::float AS revenue
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       JOIN order_lines l ON l.order_id = o.id
       WHERE o.organization_id = $1
         AND o.source = $2
         AND o.revenue > 0
         AND NOT (o.tags ~* $3)
         AND o.ship_date >= $4::date
         AND o.ship_date <= $5::date
         ${excludeDistributorAccountSql("a.name")}
       GROUP BY o.account_id, 2
     ),
     ranked AS (
       SELECT account_id, sku, revenue,
              ROW_NUMBER() OVER (PARTITION BY account_id ORDER BY revenue DESC, sku) AS rn
       FROM line_rev
       WHERE revenue > 0
     ),
     packed AS (
       SELECT account_id, jsonb_agg(jsonb_build_object('sku', sku, 'revenue', revenue) ORDER BY revenue DESC, sku) AS top_skus
       FROM ranked
       WHERE rn <= 6
       GROUP BY account_id
     )
     UPDATE account_commerce c
     SET top_skus = packed.top_skus
     FROM packed
     WHERE c.organization_id = $1 AND c.account_id = packed.account_id`,
    [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX, d365, today],
  );
}

async function rebuildChannelRollups(sql: Sql, organizationId: string, d90: string, d365: string) {
  await sql.query(`DELETE FROM account_channel_rollups WHERE organization_id = $1`, [organizationId]);
  await sql.query(
    `INSERT INTO account_channel_rollups (
       organization_id, account_id, ordering_method, direction, last_ship, revenue_90, revenue_365, rebuilt_at
     )
     SELECT organization_id, account_id, ordering_method, direction,
            MAX(ship_date),
            COALESCE(SUM(revenue) FILTER (WHERE ship_date >= $2::date), 0),
            COALESCE(SUM(revenue) FILTER (WHERE ship_date >= $3::date), 0),
            now()
     FROM orders
     WHERE organization_id = $1
       AND account_id IS NOT NULL
       AND ship_date IS NOT NULL
     GROUP BY organization_id, account_id, ordering_method, direction`,
    [organizationId, d90, d365],
  );
}
