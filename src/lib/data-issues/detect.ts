import { dsdPartnerForCompanyId } from "@/config/dsd-partners";
import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration, withGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { todayIso } from "@/lib/sources/sales-overview-model";
import {
  ISSUE_TYPES,
  OWNERS,
  OWNER_ORDER,
  issueConfig,
  type IssueTypeConfig,
  type IssueTypeKey,
  type OwnerKey,
} from "@/lib/data-issues/config";
import { loadFollowUps, type FollowUps } from "@/lib/data-issues/follow-up";
import { getDistributors } from "@/lib/directory/distributors";
import { parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";
import { lineKeySql } from "@/lib/directory/sku-pods";
import { KEHE_PO_ISSUE_DAYS } from "@/config/kehe-po";
import { kehePoDc, kehePoProblems, poStageLabel } from "@/lib/supply/kehe-po";
import { queryKehePos } from "@/lib/supply/kehe-po-load";
import { buildCtes, hubspotTypeSql, storedStatusKeySql } from "@/lib/directory/sql";
import { distributorIndustryPredicate } from "@/lib/sources/direct-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { SELF_CHAIN_CTE } from "@/lib/sources/self-distribution";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import { hubspotCompanyRecordUrl, hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import { loadMetricRecords } from "@/lib/sources/metric-records";
import { packJson, unpackJson, type Packed } from "@/lib/packed-json";
import type { CompanyRecord, OrderRecord } from "@/lib/metric-records-model";

/** One flagged record. Every row carries a read-only HubSpot link when HubSpot has the record. */
export type IssueRow = {
  id: string;
  name: string;
  hubspotId: string | null;
  hubspotUrl: string | null;
  /** The reason in one line. */
  detail: string;
  /** Extra columns, in the order they appear in the CSV. */
  fields: Record<string, string | number | null>;
  /** In-app shortcuts, such as Log a call. Present only when HubSpot writing is turned on. */
  actions?: { label: string; href: string }[];
};

export type IssueList = {
  type: IssueTypeKey;
  title: string;
  explanation: string;
  property: string;
  propertyLabel: string;
  owner: OwnerKey;
  ownerLabel: string;
  count: number;
  rows: IssueRow[];
};

export type IssueGroup = { owner: OwnerKey; label: string; note: string; issues: IssueList[]; total: number };

export type IssueReport =
  | { ok: true; generatedAt: string; lists: IssueList[]; groups: IssueGroup[] }
  | { ok: false; message: string };

type Row = Record<string, unknown>;

const str = (value: unknown) => (value == null ? "" : String(value));
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const day = (value: unknown) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return str(value).slice(0, 10) || null;
};
const money = (value: unknown) => Math.round(Number(value ?? 0) * 100) / 100;
const STATUS_LABELS: Record<string, string> = {
  key: "Key Customer",
  mature: "Mature Customer",
  new: "New Customer",
  "at-risk": "At Risk Customer",
  past: "Past Customer",
};

function company(id: string, name: string, hubspotId: string | null, detail: string, fields: IssueRow["fields"]): IssueRow {
  return { id, name, hubspotId, hubspotUrl: hubspotCompanyRecordUrl(hubspotId), detail, fields };
}

async function typeMismatch(sql: Sql, organizationId: string): Promise<IssueRow[]> {
  const { scope } = parseDirectoryScope({ range: "all" }, new Date());
  const ctes = buildCtes({ organizationId, scope, rootId: null, locationId: null });
  const result = rowsOf(
    await sql.query(
      `${ctes.text}
       SELECT ar.id::text AS id, ar.name, ar.hubspot_id, ar.status, ar.hubspot_status, ar.hubspot_type, ar.owner,
              ar.last_order::text AS last_order, ar.lifetime_revenue::float AS lifetime_revenue
         FROM acct_rows ar
         JOIN accounts x ON x.id = ar.id AND x.source = 'hubspot'
        WHERE ar.status IS NOT NULL AND ar.status IS DISTINCT FROM ar.hubspot_status
        ORDER BY ar.lifetime_revenue DESC NULLS LAST, ar.name`,
      ctes.params,
    ),
  );
  return result.map((row) => {
    const hubspotType = str(row.hubspot_type);
    const calculated = STATUS_LABELS[str(row.status)] ?? str(row.status);
    const detail = hubspotType
      ? `HubSpot Type is "${hubspotType}". Orders say ${calculated}.`
      : `HubSpot Type is blank. Orders say ${calculated}.`;
    return company(str(row.id), str(row.name), str(row.hubspot_id) || null, detail, {
      "HubSpot Type": hubspotType || null,
      "Status from orders": calculated,
      Owner: str(row.owner) || null,
      "Last order": day(row.last_order),
      "Lifetime revenue": money(row.lifetime_revenue),
    });
  });
}

/** Days without a paid order after which ARK's orders no longer call a location a customer (trackedTypeCase). */
const ACTIVE_DAYS = 180;

/**
 * Locations where the HubSpot Type and paid orders disagree on whether the store is a customer now. The map, Find Us
 * and the customer counts use the HubSpot Type; this is the check. Reasons, first match wins:
 * - HubSpot customer, no paid order in 180 days: last paid order over 180 days ago; orders on the company but only
 *   $0 or credits; orders on the company but none are retailer sales; paid orders on another company in the same
 *   chain; paid orders on another company at the same street number and street name in the same state (possibly the
 *   same store); otherwise no linked paid orders.
 * - Paid order in 180 days, HubSpot not a current customer: HubSpot says Past Customer, another Type, or is blank.
 */
async function customerTypeMismatch(sql: Sql, organizationId: string, today: string): Promise<IssueRow[]> {
  const { scope } = parseDirectoryScope({ range: "all" }, new Date());
  const ctes = buildCtes({ organizationId, scope: { ...scope, asOf: today, today }, rootId: null, locationId: null });
  const asOf = ctes.asOfSlot;
  const street = (alias: string) =>
    `NULLIF(lower(substring(btrim(${alias}.address) FROM '^\\s*(\\d+\\s+[A-Za-z0-9]+)')), '')`;
  const result = rowsOf(
    await sql.query(
      `${ctes.text},
       ${SELF_CHAIN_CTE},
       parents AS (SELECT DISTINCT root_id FROM tree WHERE id <> root_id),
       co AS (
         SELECT a.id, a.name, a.external_id, NULLIF(a.state_code, '') AS state, t.root_id, NULLIF(btrim(a.owner_name), '') AS owner,
                ${hubspotTypeSql("h", "a")} AS hubspot_type,
                ${storedStatusKeySql(hubspotTypeSql("h", "a"))} AS hubspot_key,
                ${street("a")} AS street,
                l.last_order, l.orders_to_date,
                ${trackedTypeCase("l.orders_to_date", "l.last_order", asOf)} AS ark_type
         FROM tree t
         JOIN accounts a ON a.id = t.id
         LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
         LEFT JOIN loc l ON l.loc_id = a.id
         LEFT JOIN self_chain sc ON sc.root_id = t.root_id
         LEFT JOIN parents pa ON pa.root_id = a.id
         WHERE sc.root_id IS NULL
           AND NOT (${distributorIndustryPredicate()})
           ${excludeDistributorAccountSql("a")}
           -- A chain parent that does not order is an account, not a location.
           AND (l.loc_id IS NOT NULL OR pa.root_id IS NULL)
       ),
       flagged AS (
         SELECT c.*,
                CASE WHEN c.hubspot_key IN ('key', 'mature', 'new', 'at-risk') THEN 'hubspot' ELSE 'orders' END AS side
         FROM co c
         WHERE (c.hubspot_key IN ('key', 'mature', 'new', 'at-risk') AND c.ark_type IS NULL)
            OR (c.ark_type IS NOT NULL AND c.hubspot_key IS DISTINCT FROM 'key' AND c.hubspot_key IS DISTINCT FROM 'mature'
                AND c.hubspot_key IS DISTINCT FROM 'new' AND c.hubspot_key IS DISTINCT FROM 'at-risk')
       )
       SELECT f.id::text AS id, f.name, f.external_id AS hubspot_id, f.state, f.owner, f.side, f.hubspot_type, f.ark_type,
              f.last_order::text AS last_order,
              o.orders_any, o.orders_positive, o.last_any::text AS last_any,
              (SELECT x.name FROM loc l2 JOIN accounts x ON x.id = l2.loc_id
                WHERE l2.root_id = f.root_id AND l2.loc_id <> f.id AND (${asOf}::date - l2.last_order) < ${ACTIVE_DAYS}
                ORDER BY l2.last_order DESC LIMIT 1) AS chain_other,
              (SELECT x.name FROM loc l3 JOIN accounts x ON x.id = l3.loc_id
                WHERE f.street IS NOT NULL AND ${street("x")} = f.street AND NULLIF(x.state_code, '') IS NOT DISTINCT FROM f.state
                  AND l3.loc_id <> f.id AND (${asOf}::date - l3.last_order) < ${ACTIVE_DAYS}
                ORDER BY l3.last_order DESC LIMIT 1) AS address_other
       FROM flagged f
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS orders_any,
                (COUNT(*) FILTER (WHERE COALESCE(o.revenue, 0) > 0))::int AS orders_positive,
                MAX(o.ship_date) AS last_any
         FROM orders o WHERE o.organization_id = $1 AND o.account_id = f.id
       ) o ON TRUE
       ORDER BY f.side, f.last_order DESC NULLS LAST, f.name`,
      ctes.params,
    ),
  );
  return result.map((row) => {
    const hubspotType = str(row.hubspot_type);
    const ark = str(row.ark_type);
    const last = day(row.last_order);
    let reason: string;
    if (str(row.side) === "hubspot") {
      if (last) reason = `Last paid order ${last}, over ${ACTIVE_DAYS} days ago`;
      else if (Number(row.orders_any) > 0 && Number(row.orders_positive) === 0) reason = "$0 orders or credits only";
      else if (Number(row.orders_any) > 0) reason = "Its orders are not retailer sales (distributor or other orders)";
      else if (row.chain_other) reason = `No orders of its own; paid orders sit on ${str(row.chain_other)} in the same chain`;
      else if (row.address_other) reason = `No orders of its own; paid orders sit on ${str(row.address_other)} at the same street address (possibly the same store)`;
      else reason = "No linked paid orders";
    } else if (/^past customer$/i.test(hubspotType)) reason = `HubSpot says Past Customer, last paid order ${last}`;
    else if (hubspotType) reason = `HubSpot Type is "${hubspotType}", last paid order ${last}`;
    else reason = `HubSpot Type is blank, last paid order ${last}`;
    const side = str(row.side) === "hubspot" ? "HubSpot says customer, no paid order in 180 days" : "Paid order in 180 days, HubSpot not a current customer";
    return company(str(row.id), str(row.name), str(row.hubspot_id) || null, `${side}. ${reason}.`, {
      Mismatch: side,
      Reason: reason,
      "HubSpot Type": hubspotType || null,
      "Status from orders": ark || "Not a customer (no paid order in 180 days)",
      "Last paid order": last,
      State: str(row.state) || null,
      Owner: str(row.owner) || null,
    });
  });
}

async function missingIndustry(today: string): Promise<IssueRow[]> {
  const result = await loadMetricRecords({
    metric: "missing-industry",
    region: "nationwide",
    from: null,
    to: null,
    channel: "all",
    partner: null,
    today,
  });
  if (!result.ok) throw new Error(result.message);
  // Companies that have ordered first: those are the ones skewing the Industry Type reports.
  const ordered = [...(result.rows as CompanyRecord[])].sort(
    (a, b) => (b.lastOrderDate || "").localeCompare(a.lastOrderDate || "") || a.name.localeCompare(b.name),
  );
  return ordered.map((row) =>
    company(row.id, row.name, row.hubspotId || null, "Industry Type is blank in HubSpot.", {
      State: row.state || null,
      "Ordering Method": row.channel || null,
      Owner: row.owner || null,
      "Last order": row.lastOrderDate || null,
      "Revenue this year": money(row.ytdRevenue),
    }),
  );
}

async function unclassifiedOrders(today: string): Promise<IssueRow[]> {
  const result = await loadMetricRecords({
    metric: "unclassified-orders",
    region: "nationwide",
    from: null,
    to: null,
    channel: "all",
    partner: null,
    today,
  });
  if (!result.ok) throw new Error(result.message);
  return (result.rows as OrderRecord[]).map((row) => ({
    id: row.id,
    name: row.company ? `${row.orderNumber} · ${row.company}` : row.orderNumber || "Order",
    hubspotId: row.hubspotId || null,
    hubspotUrl: hubspotOrderRecordUrl(row.hubspotId) ?? null,
    detail: "The order does not match Direct, KEHE, DSD, or UNFI.",
    fields: { "Order number": row.orderNumber || null, Company: row.company || null, "Order date": row.date || null, Amount: money(row.amount) },
  }));
}

async function chainNameOnly(sql: Sql, organizationId: string): Promise<IssueRow[]> {
  const result = rowsOf(
    await sql.query(
      `SELECT a.id::text AS id, a.name, a.external_id AS hubspot_id, btrim(a.chain_name) AS chain_name,
              COALESCE(NULLIF(btrim(a.state_code), ''), NULLIF(btrim(a.region), '')) AS state,
              NULLIF(btrim(a.owner_name), '') AS owner,
              (SELECT COUNT(*) FROM orders o WHERE o.organization_id = a.organization_id AND o.account_id = a.id)::int AS orders,
              COALESCE((SELECT SUM(o.revenue) FROM orders o WHERE o.organization_id = a.organization_id AND o.account_id = a.id), 0)::float AS revenue
         FROM accounts a
        WHERE a.organization_id = $1 AND a.source = 'hubspot'
          AND a.parent_account_id IS NULL
          AND NULLIF(btrim(a.chain_name), '') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM accounts c WHERE c.parent_account_id = a.id)
        ORDER BY lower(btrim(a.chain_name)), a.name`,
      [organizationId],
    ),
  );
  return result.map((row) =>
    company(str(row.id), str(row.name), str(row.hubspot_id) || null, `Chain name "${str(row.chain_name)}" but no parent company record.`, {
      "Chain name": str(row.chain_name),
      State: str(row.state) || null,
      Owner: str(row.owner) || null,
      Orders: Number(row.orders ?? 0),
      Revenue: money(row.revenue),
    }),
  );
}

async function dsdNoThrough(): Promise<IssueRow[]> {
  const { scope } = parseDirectoryScope({ range: "all" }, new Date());
  const filters = { ...parseDistributorFilters({ status: "active,past", kind: "dsd" }), page: 1, pageSize: 100000 };
  const result = await getDistributors({ scope, filters });
  if (result.state !== "ready") throw new Error(result.state === "error" ? result.message : "The database is not connected.");
  return result.data.rows
    // Only partners in the DSD partner table are expected to have sales through. Other distributors simply show
    // "No sales through data provided" on their page. That is not an error.
    .filter((row) => !row.hasThroughData && Boolean(dsdPartnerForCompanyId(row.hubspotId)))
    .map((row) =>
      company(row.id, row.name, row.hubspotId, "No retailer orders are attributed to this configured DSD partner.", {
        Status: row.status,
        Owner: row.owner,
        "Sales to": money(row.salesTo),
        "First order date": row.firstOrderDate,
        "Last order": row.lastOrder,
      }),
    );
}

async function dsdUnknownPartner(sql: Sql, organizationId: string): Promise<IssueRow[]> {
  const result = rowsOf(
    await sql.query(
      `SELECT o.id::text AS id, o.external_id AS hubspot_id, o.ship_date::text AS ship_date, o.revenue::float AS revenue,
              o.dsd_label, o.source_store, NULLIF(btrim(split_part(o.tags, ' | ', 1)), '') AS order_number,
              a.name AS company
         FROM orders o
         LEFT JOIN accounts a ON a.id = o.account_id
        WHERE o.organization_id = $1 AND o.source = 'hubspot' AND o.ordering_method = 'DSD' AND o.direction = 'through'
          AND o.dsd_read AND o.dsd_partner_key IS NULL
        ORDER BY o.ship_date DESC NULLS LAST, o.external_id`,
      [organizationId],
    ),
  );
  return result.map((row) => {
    const label = str(row.dsd_label);
    const store = str(row.source_store);
    return {
      id: str(row.id),
      name: row.company ? `${str(row.order_number) || "Order"} · ${str(row.company)}` : str(row.order_number) || "Order",
      hubspotId: str(row.hubspot_id) || null,
      hubspotUrl: hubspotOrderRecordUrl(str(row.hubspot_id)) ?? null,
      detail: `DSD Partner "${label || "(blank)"}" and Source Store "${store || "(blank)"}" are not in the DSD partner table.`,
      fields: {
        "Order number": str(row.order_number) || null,
        Company: str(row.company) || null,
        "DSD Partner": label || null,
        "Source Store": store || null,
        "Order date": day(row.ship_date),
        Amount: money(row.revenue),
      },
    } satisfies IssueRow;
  });
}

/** Stored HubSpot line names missing from the synced crosswalk. Empty until the sheet has been synced once. */
async function unmappedSkuLines(sql: Sql, organizationId: string): Promise<IssueRow[]> {
  const result = rowsOf(
    await sql.query(
      `SELECT l.line_pipeline AS pipeline, l.line_name AS name, COUNT(*)::int AS lines,
              COALESCE(SUM(l.revenue), 0)::float AS revenue, MAX(o.ship_date)::text AS last_order,
              (ARRAY_AGG(o.hubspot_object_id ORDER BY o.ship_date DESC NULLS LAST))[1] AS hubspot_id,
              (ARRAY_AGG(NULLIF(btrim(split_part(o.tags, ' | ', 1)), '') ORDER BY o.ship_date DESC NULLS LAST))[1] AS order_number
         FROM order_lines l
         JOIN orders o ON o.id = l.order_id
        WHERE o.organization_id = $1 AND o.source = 'hubspot' AND l.line_name IS NOT NULL
          AND EXISTS (SELECT 1 FROM sku_crosswalk_lines x WHERE x.organization_id = $1)
          AND NOT EXISTS (
            SELECT 1 FROM sku_crosswalk_lines cl
             WHERE cl.organization_id = $1 AND cl.pipeline = l.line_pipeline AND cl.name_key = ${lineKeySql("l.line_name")}
          )
        GROUP BY 1, 2
        ORDER BY 4 DESC, 3 DESC, 2`,
      [organizationId],
    ),
  );
  return result.map((row) => {
    const hubspotId = str(row.hubspot_id) || null;
    return {
      id: `${str(row.pipeline)}|${str(row.name)}`,
      name: str(row.name),
      hubspotId,
      hubspotUrl: hubspotId ? (hubspotOrderRecordUrl(hubspotId) ?? null) : null,
      detail: `Not on the "${str(row.pipeline)}" names in the SKU crosswalk sheet.`,
      fields: {
        "Line item name": str(row.name),
        Pipeline: str(row.pipeline) || null,
        "Line items": Number(row.lines) || 0,
        Amount: money(row.revenue),
        "Last order date": day(row.last_order),
        "Latest order": str(row.order_number) || null,
      },
    } satisfies IssueRow;
  });
}

async function geocodeIssues(sql: Sql, organizationId: string, failed: boolean): Promise<IssueRow[]> {
  const result = rowsOf(
    await sql.query(
      `SELECT a.id::text AS id, a.name, a.external_id AS hubspot_id, g.status, g.quality, g.input_address,
              NULLIF(btrim(a.owner_name), '') AS owner,
              COALESCE((SELECT SUM(o.revenue) FROM orders o WHERE o.organization_id = a.organization_id AND o.account_id = a.id), 0)::float AS revenue,
              g.geocoded_at::date::text AS geocoded
         FROM location_geocodes g
         JOIN accounts a ON a.id = g.account_id AND a.source = 'hubspot'
        WHERE g.organization_id = $1
          AND ${failed ? "g.status <> 'matched'" : "g.status = 'matched' AND g.quality = 'approximate'"}
        ORDER BY revenue DESC, a.name`,
      [organizationId],
    ),
  );
  const reason: Record<string, string> = {
    no_match: "Census found no match for this address.",
    tie: "Census found more than one equally good match.",
    no_address: "No street address in HubSpot to look up.",
    matched: "Census matched it as a non-exact address.",
  };
  return result.map((row) =>
    company(str(row.id), str(row.name), str(row.hubspot_id) || null, reason[str(row.status)] ?? "Not geocoded.", {
      "Address sent to Census": str(row.input_address) || null,
      Result: str(row.status) === "matched" ? "approximate" : str(row.status),
      Owner: str(row.owner) || null,
      Revenue: money(row.revenue),
      "Geocoded on": str(row.geocoded) || null,
    }),
  );
}

async function kehePoUnmatched(sql: Sql, organizationId: string, today: string): Promise<IssueRow[]> {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - KEHE_PO_ISSUE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const pos = await queryKehePos(sql, organizationId, since);
  return pos
    .map((po) => ({ po, problems: kehePoProblems(po) }))
    .filter((entry) => entry.problems.length)
    .reverse()
    .map(({ po, problems }) => ({
      id: po.objectId,
      name: po.name,
      hubspotId: po.objectId,
      hubspotUrl: hubspotOrderRecordUrl(po.objectId) ?? null,
      detail: problems.join(" "),
      fields: {
        "PO date": po.poDate,
        DC: kehePoDc(po)?.code ?? null,
        Notes: po.note,
        "Shipping address": [po.shipCity, po.shipState].filter(Boolean).join(", ") || null,
        Stage: poStageLabel(po),
      },
    }));
}

function buildList(config: IssueTypeConfig, rows: IssueRow[]): IssueList {
  return {
    type: config.key,
    title: config.title,
    explanation: config.explanation,
    property: config.property,
    propertyLabel: config.propertyLabel,
    owner: config.owner,
    ownerLabel: OWNERS[config.owner].label,
    count: rows.length,
    rows,
  };
}

type Shared = { followUps?: Promise<FollowUps> };

async function loadRows(key: IssueTypeKey, sql: Sql, organizationId: string, today: string, shared: Shared): Promise<IssueRow[]> {
  const followUps = () => {
    if (!shared.followUps) {
      const loading = loadFollowUps(sql, organizationId);
      shared.followUps = loading;
      // A failed read is not kept, so the next build tries again.
      loading.catch(() => {
        if (shared.followUps === loading) shared.followUps = undefined;
      });
    }
    return shared.followUps;
  };
  switch (key) {
    case "followup_key_no_contact":
      return (await followUps()).keyNoContact;
    case "followup_at_risk_no_outreach":
      return (await followUps()).atRiskNoOutreach;
    case "followup_new_no_contact":
      return (await followUps()).newNoContact;
    case "followup_overdue_tasks":
      return (await followUps()).overdueTasks;
    case "type_mismatch":
      return typeMismatch(sql, organizationId);
    case "customer_type_mismatch":
      return customerTypeMismatch(sql, organizationId, today);
    case "missing_industry_type":
      return missingIndustry(today);
    case "unclassified_orders":
      return unclassifiedOrders(today);
    case "chain_name_only":
      return chainNameOnly(sql, organizationId);
    case "dsd_no_through":
      return dsdNoThrough();
    case "dsd_unknown_partner":
      return dsdUnknownPartner(sql, organizationId);
    case "unmapped_sku_line":
      return unmappedSkuLines(sql, organizationId);
    case "kehe_po_unmatched":
      return kehePoUnmatched(sql, organizationId, today);
    case "geocode_failed":
      return geocodeIssues(sql, organizationId, true);
    case "geocode_approximate":
      return geocodeIssues(sql, organizationId, false);
  }
}

/**
 * Every issue list, grouped by the system expected to own the field. Read-only. Kept in the shared cache with the sales
 * pages, keyed by data version and day (UTC and Pacific, since the checks use both), so a repeat visit reads no database.
 */
export async function loadIssueReport(only?: IssueTypeKey): Promise<IssueReport> {
  if (!hasDatabase() || !getSql()) return { ok: false, message: "The database is not connected." };
  const now = new Date();
  const utcDay = now.toISOString().slice(0, 10);
  const day = todayIso(now);
  try {
    return await (only
      ? dataGeneration().then((generation) => cachedIssueListFor(generation, utcDay, day, only)).then(oneListReport)
      : dataGeneration().then((generation) => allIssuesFor(generation, utcDay, day)));
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}

/**
 * Every list, each read from its own shared result. All lists together are about 3 MB, too large for one shared entry,
 * so a single whole-report entry was never kept and every visit rebuilt it (about 7 seconds). One list at a time is kept.
 */
async function allIssuesFor(generation: number, utcDay: string, day: string): Promise<AllIssues> {
  const saved = await Promise.all(
    ISSUE_TYPES.map((config) => cachedIssueListFor(generation, utcDay, day, config.key)),
  );
  const lists = saved.map((entry) => unpackJson(entry.list));
  const generatedAt = saved.map((entry) => entry.generatedAt).sort()[0] ?? new Date().toISOString();
  return { ok: true, generatedAt, lists, groups: groupLists(lists), builtAt: saved.map((entry) => entry.generatedAt) };
}

type AllIssues = Extract<IssueReport, { ok: true }> & { builtAt: string[] };
type SavedList = { generatedAt: string; list: Packed<IssueList> };

function oneListReport(entry: SavedList): IssueReport {
  const lists = [unpackJson(entry.list)];
  return { ok: true, generatedAt: entry.generatedAt, lists, groups: groupLists(lists) };
}

function groupLists(lists: IssueList[]): IssueGroup[] {
  return OWNER_ORDER.map((owner) => {
    const issues = lists.filter((list) => list.owner === owner);
    return { owner, label: OWNERS[owner].label, note: OWNERS[owner].note, issues, total: issues.reduce((sum, list) => sum + list.count, 0) };
  }).filter((group) => group.issues.length > 0);
}

/** One list, compressed: the shared cache takes at most 2 MB an entry and the longest list is about 1.5 MB as JSON. */
async function cachedIssueListFor(generation: number, utcDay: string, day: string, type: IssueTypeKey): Promise<SavedList> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  // Reads the distributor list, a shared result too: it must use this version.
  const report = await withGeneration(generation, () => buildIssueReport(type, sharedFor(`${generation}|${utcDay}|${day}`)));
  if (!report.ok) throw new Error(report.message);
  return { generatedAt: report.generatedAt, list: packJson(report.lists[0]) };
}

/** How many rows of each list the Data issues page sends at first. "Show more" loads the rest 100 at a time. */
export const ISSUE_PREVIEW_ROWS = 100;
/** The page's columns and shortcuts come from the first this many rows of a list, as before rows loaded in steps. */
const ISSUE_COLUMN_ROWS = 50;

/** A list as the Data issues page first shows it: its first rows, its full count, and its table's columns. */
export type IssuePreviewList = Omit<IssueList, "rows"> & {
  rows: IssueRow[];
  columns: string[];
  hasActions: boolean;
  /** When this list was built. "Show more" checks it, so it never mixes rows from two builds of a list. */
  builtAt: string;
};
export type IssuePreview =
  | {
      ok: true;
      generatedAt: string;
      lists: IssuePreviewList[];
      groups: (Omit<IssueGroup, "issues"> & { types: IssueTypeKey[] })[];
    }
  | { ok: false; message: string };

/**
 * The Data issues page's first view: every count and group, and only the first ISSUE_PREVIEW_ROWS rows of each list.
 * Cut from the same shared report as the CSV and API, so counts and rows agree; it is shared too, so a visit reads
 * this small result instead of every row of every list.
 */
export async function loadIssuePreview(): Promise<IssuePreview> {
  if (!hasDatabase() || !getSql()) return { ok: false, message: "The database is not connected." };
  const now = new Date();
  try {
    const utcDay = now.toISOString().slice(0, 10);
    const day = todayIso(now);
    return await dataGeneration().then((generation) => cachedIssuePreviewFor(generation, utcDay, day));
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}

async function cachedIssuePreviewFor(generation: number, utcDay: string, day: string): Promise<IssuePreview> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  // Every list under the same version (each throws rather than returning a failed report).
  return issuePreview(await allIssuesFor(generation, utcDay, day));
}

/** Pure, for tests: the preview of a full report. */
export function issuePreview(
  report: Extract<IssueReport, { ok: true }> & { builtAt?: string[] },
): Extract<IssuePreview, { ok: true }> {
  return {
    ok: true,
    generatedAt: report.generatedAt,
    lists: report.lists.map((list, index) => {
      const first = list.rows.slice(0, ISSUE_COLUMN_ROWS);
      return {
        ...list,
        rows: list.rows.slice(0, ISSUE_PREVIEW_ROWS),
        columns: [...new Set(first.flatMap((row) => Object.keys(row.fields)))].slice(0, 5),
        hasActions: first.some((row) => row.actions?.length),
        builtAt: report.builtAt?.[index] ?? report.generatedAt,
      };
    }),
    groups: report.groups.map(({ issues, ...group }) => ({ ...group, types: issues.map((list) => list.type) })),
  };
}

/** Rows `offset` to `offset + limit` of one list, for "Show more". From the same shared report as the CSV. */
export async function loadIssueRows(
  type: IssueTypeKey,
  offset: number,
  limit: number,
): Promise<{ ok: true; rows: IssueRow[]; count: number; builtAt: string } | { ok: false; message: string }> {
  const report = await loadIssueReport(type);
  if (!report.ok) return report;
  const list = report.lists[0];
  return { ok: true, rows: list.rows.slice(offset, offset + limit), count: list.count, builtAt: report.generatedAt };
}

/**
 * The four follow-up lists come from one read. Each list is now its own shared result, so lists built together on this
 * server (same data version and day, within two minutes) share that read instead of making it four times. Later builds
 * read again: the follow-up checks depend on the time of day (overdue tasks, last contact).
 */
const SHARED_BUILD_MS = 2 * 60 * 1000;
let sharedBuild: { key: string; at: number; shared: Shared } | null = null;
function sharedFor(key: string): Shared {
  if (sharedBuild?.key !== key || Date.now() - sharedBuild.at > SHARED_BUILD_MS) {
    sharedBuild = { key, at: Date.now(), shared: {} };
  }
  return sharedBuild.shared;
}

async function buildIssueReport(only?: IssueTypeKey, shared: Shared = {}): Promise<IssueReport> {
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const today = new Date().toISOString().slice(0, 10);
    const configs = only ? ISSUE_TYPES.filter((issue) => issue.key === only) : ISSUE_TYPES;
    const lists = await Promise.all(
      configs.map(async (config) => buildList(config, await loadRows(config.key, sql, organizationId, today, shared))),
    );
    return { ok: true, generatedAt: new Date().toISOString(), lists, groups: groupLists(lists) };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}

export function isIssueType(value: string | null | undefined): value is IssueTypeKey {
  return Boolean(value && issueConfig(value));
}

export type IssueCount = { type: IssueTypeKey; title: string; count: number; ownerLabel: string };

const COUNT_TTL_MS = 5 * 60 * 1000;
let countCache: { at: number; counts: IssueCount[] } | null = null;

/**
 * Counts for the dashboard card. Built from the same lists as the Data issues page so the numbers agree.
 * Kept for a few minutes per server instance because the checks scan every account.
 */
export async function loadIssueCounts(): Promise<{ ok: true; counts: IssueCount[] } | { ok: false; message: string }> {
  if (countCache && Date.now() - countCache.at < COUNT_TTL_MS) return { ok: true, counts: countCache.counts };
  const report = await loadIssueReport();
  if (!report.ok) return report;
  const counts = report.lists.map((list) => ({ type: list.type, title: list.title, count: list.count, ownerLabel: list.ownerLabel }));
  countCache = { at: Date.now(), counts };
  return { ok: true, counts };
}

function csvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV for one issue list: fixed columns first, then that list's own columns. */
export function issueCsv(list: IssueList) {
  const extra = [...new Set(list.rows.flatMap((row) => Object.keys(row.fields)))];
  const header = ["Issue", "Name", "HubSpot ID", "HubSpot link", "What is wrong", "HubSpot property", "Expected owner", ...extra];
  const lines = list.rows.map((row) =>
    [
      list.title,
      row.name,
      row.hubspotId,
      row.hubspotUrl,
      row.detail,
      list.propertyLabel,
      list.ownerLabel,
      ...extra.map((key) => row.fields[key] ?? ""),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
