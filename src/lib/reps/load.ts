import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { REP_ACTIVITY_DAYS } from "@/config/sales-reps";
import { SALES_FOLLOW_UP } from "@/config/sales-follow-up";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { buysThroughFromKeys } from "@/lib/directory/rows";
import { podLineSql } from "@/lib/directory/sku-pods";
import { buildCtes } from "@/lib/directory/sql";
import type { DirectoryScope, DirectoryStatus } from "@/lib/directory/types";
import { packJson, unpackJson } from "@/lib/packed-json";
import { podSpellCtes, type PodKind } from "@/lib/pods/events";
import type { RepSnapshot } from "@/lib/reps/model";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

export type RepResult = { state: "no-database" } | { state: "error"; message: string } | { state: "ready"; data: RepSnapshot };

/** Everyone's book for a region and period. Kept in the shared cache with the sales pages. */
export async function loadRepSnapshot(scope: RepScope & { today: string }): Promise<RepResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const { region, from, to, compareFrom, compareTo, asOf, today } = scope;
    return { state: "ready", data: unpackJson(await cachedSnapshot(region, from, to, compareFrom, compareTo, asOf, today)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedSnapshot(
  region: RegionKey,
  from: string | null,
  to: string | null,
  compareFrom: string | null,
  compareTo: string | null,
  asOf: string,
  today: string,
) {
  return dataGeneration().then((generation) => cachedSnapshotFor(generation, region, from, to, compareFrom, compareTo, asOf, today));
}

async function cachedSnapshotFor(
  generation: number,
  region: RegionKey,
  from: string | null,
  to: string | null,
  compareFrom: string | null,
  compareTo: string | null,
  asOf: string,
  today: string,
) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return packJson(await queryReps(sql, organizationId, { region, from, to, compareFrom, compareTo, asOf }, today));
}

type RepScope = Pick<DirectoryScope, "region" | "from" | "to" | "compareFrom" | "compareTo" | "asOf">;

export async function queryReps(sql: Sql, organizationId: string, period: RepScope, today: string): Promise<RepSnapshot> {
  const scope = { ...period, periodLabel: "" } as DirectoryScope;
  const books = () => {
    const ctes = buildCtes({ organizationId, scope, rootId: null, locationId: null });
    return { ...ctes, todaySlot: ctes.bind(today) };
  };
  const base = books();
  const contact = base.bind([...SALES_FOLLOW_UP.contactTypes]);
  const moves = books();
  const start = moves.bind(period.from ?? "1900-01-01");
  const [bookRows, podRows, activityRows] = await Promise.all([
    sql.query(
      `${base.text},
       last_touch AS (
         SELECT t.root_id, MAX(act.occurred_at) AS last_contact
         FROM tree t
         JOIN accounts a ON a.id = t.id
         JOIN hubspot_activity_companies l ON l.organization_id = $1 AND l.company_external_id = a.external_id
         JOIN hubspot_activities act ON act.organization_id = l.organization_id
          AND act.activity_type = l.activity_type AND act.external_id = l.external_id
         WHERE act.activity_type = ANY(${contact}::text[])
           AND (act.occurred_at AT TIME ZONE 'America/Los_Angeles')::date <= ${base.todaySlot}::date
         GROUP BY 1
       )
       SELECT
         (SELECT json_agg(json_build_array(x.id, x.name, x.state, x.account_id, x.account_name, x.has_parent_account, x.owner,
                   x.status, x.first_order, x.last_order, x.period_revenue, x.prior_revenue, x.keys, x.lifetime_revenue, x.skus,
                   x.cans_unreported, x.rr_monthly, x.rr_too_early)) FROM loc_rows x) AS locations,
         (SELECT json_agg(json_build_array(x.id, x.name, x.owner, x.status, x.total_locations, x.last_order,
                   (lt.last_contact AT TIME ZONE 'America/Los_Angeles')::date, x.period_revenue, x.prior_revenue, x.keys, x.skus,
                   x.cans_unreported, x.rr_monthly, x.rr_too_early))
          FROM acct_rows x LEFT JOIN last_touch lt ON lt.root_id = x.id) AS accounts`,
      base.params,
    ),
    sql.query(
      `${moves.text},
       every_line AS (${podLineSql({ orders: "paid", orgSlot: "$1", keep: ["loc_id", "ship_date"] })}),
       ${podSpellCtes("every_line")}
       SELECT NULLIF(btrim(a.owner_name), '') AS owner, s.kind,
              COUNT(*) FILTER (WHERE s.gained >= ${start}::date AND s.gained <= ${moves.asOfSlot}::date)::int AS gained,
              COUNT(*) FILTER (WHERE s.lost >= ${start}::date AND s.lost <= ${moves.asOfSlot}::date)::int AS lost
       FROM pod_spells s JOIN accounts a ON a.id = s.loc_id
       WHERE ${moves.todaySlot}::date IS NOT NULL
       GROUP BY 1, 2`,
      moves.params,
    ),
    sql.query(
      `SELECT NULLIF(btrim(owner_name), '') AS owner, COUNT(*)::int AS n
       FROM hubspot_activities
       WHERE organization_id = $1 AND activity_type = ANY($2::text[])
         AND (occurred_at AT TIME ZONE 'America/Los_Angeles')::date > $3::date - ${REP_ACTIVITY_DAYS}
         AND (occurred_at AT TIME ZONE 'America/Los_Angeles')::date <= $3::date
       GROUP BY 1`,
      [organizationId, [...SALES_FOLLOW_UP.contactTypes], today],
    ),
  ]);
  const book = asRows(bookRows)[0] ?? {};
  const list = (value: unknown) => (Array.isArray(value) ? (value as unknown[][]) : []);
  return {
    today,
    asOf: period.asOf,
    locations: list(book.locations).map((v) => ({
      id: str(v[0]),
      name: str(v[1]) || "Unnamed location",
      state: blank(v[2]),
      accountId: str(v[3]),
      accountName: str(v[4]) || "Unnamed account",
      hasParent: v[5] === true,
      owner: blank(v[6]),
      status: blank(v[7]) as DirectoryStatus | null,
      firstOrder: dateOnly(v[8]),
      lastOrder: dateOnly(v[9]),
      revenue: num(v[10]),
      prior: num(v[11]),
      buys: buysThroughFromKeys(v[12]),
      lifetime: num(v[13]),
      canPods: num(v[14]),
      cansUnreported: v[15] === true,
      runRate: v[16] == null ? null : num(v[16]),
      runRateTooEarly: v[17] === true,
    })),
    accounts: list(book.accounts).map((v) => ({
      id: str(v[0]),
      name: str(v[1]) || "Unnamed account",
      owner: blank(v[2]),
      status: blank(v[3]) as DirectoryStatus | null,
      locations: num(v[4]),
      lastOrder: dateOnly(v[5]),
      lastContact: dateOnly(v[6]),
      revenue: num(v[7]),
      prior: num(v[8]),
      buys: buysThroughFromKeys(v[9]),
      canPods: num(v[10]),
      cansUnreported: v[11] === true,
      runRate: v[12] == null ? null : num(v[12]),
      runRateTooEarly: v[13] === true,
    })),
    pods: asRows(podRows).map((row) => ({
      owner: blank(row.owner),
      kind: str(row.kind) as PodKind,
      gained: num(row.gained),
      lost: num(row.lost),
    })),
    activities: asRows(activityRows).map((row) => ({ owner: blank(row.owner), count: num(row.n) })),
  };
}
