import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import { queryChainStoreRunRateRow } from "@/lib/run-rate-load";
import type { Sql } from "@/lib/db";
import { channelDistributor, type DistributorCompany } from "@/lib/directory/account-view";
import { asRows, blank, dateOnly, num, round1, str, withDirectoryDb } from "@/lib/directory/db-access";
import { distributorStatusFromType } from "@/lib/directory/distributors";
import { loadExtras } from "@/lib/directory/extras";
import { isUuid } from "@/lib/directory/params";
import { toAccountRow, toLocationRow } from "@/lib/directory/rows";
import { buildCtes, hubspotTypeSql, industrySql, storedStatusKeySql, windowSql } from "@/lib/directory/sql";
import type {
  AccountChannelRow,
  AccountDetail,
  AccountLocationRow,
  AccountRow,
  BuysThroughChannel,
  DirectoryScope,
  Loaded,
  LocationDetail,
} from "@/lib/directory/types";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { keheFillOrderSql } from "@/lib/sources/kehe-fill";
import { storeRegionSql } from "@/lib/sources/landed-state";

/** The account (chain root) for a company id, or null when the id is not a HubSpot company. */
async function resolveRoot(sql: Sql, organizationId: string, id: string) {
  const rows = asRows(
    await sql.query(
      `SELECT a.id::text AS id, a.address,
              (CASE WHEN a.parent_account_id IS NULL THEN a.id ELSE COALESCE(account_root_id(a.id), a.id) END)::text AS root_id
       FROM accounts a
       WHERE a.id = $2::uuid AND a.organization_id = $1 AND a.source = 'hubspot'`,
      [organizationId, id],
    ),
  );
  const row = rows[0];
  return row ? { id: str(row.id), rootId: str(row.root_id), address: blank(row.address) } : null;
}

/** getAccount(id): the account with its locations, monthly revenue, orders, SKUs, and contacts. */
export function getAccount(id: string, scope: DirectoryScope): Promise<Loaded<AccountDetail>> {
  if (!isUuid(id)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<AccountDetail>(async (sql, organizationId) => {
    const found = await resolveRoot(sql, organizationId, id);
    if (!found) return { state: "not-found" };
    if (found.rootId !== found.id) return { state: "redirect", to: `/accounts/${found.rootId}` };
    const { account, locations } = await loadAccountWithLocations(sql, organizationId, scope, found.id);
    if (!account) return { state: "not-found" };
    const [extras, channels] = await Promise.all([
      loadExtras(sql, organizationId, scope, {
        rootId: found.id,
        contactCompanyIds: account.hubspotId ? [account.hubspotId] : [],
      }),
      loadChannels(sql, organizationId, scope, { rootId: found.id }),
    ]);
    return { state: "ready", data: { account, locations, channels, address: found.address, extras, scope } };
  });
}

/** Every channel and DSD partner the account or location has bought through, with the distributor page to link to. */
async function loadChannels(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  target: { rootId?: string; locationId?: string },
): Promise<AccountChannelRow[]> {
  const ctes = buildCtes({ organizationId, scope, ...target });
  const cur = windowSql("p.ship_date", scope.from, scope.to, ctes.bind);
  const rows = asRows(
    await sql.query(
      `${ctes.text}
       SELECT p.channel, CASE WHEN p.channel = 'DSD' THEN p.partner ELSE '' END AS partner,
              COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS revenue,
              COUNT(*) FILTER (WHERE ${cur})::int AS orders,
              (MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${ctes.asOfSlot}::date))::text AS last_order
       FROM paid p
       GROUP BY 1, 2
       ORDER BY 3 DESC, 5 DESC NULLS LAST, 1, 2`,
      ctes.params,
    ),
  );
  const companies = rows.some((row) => str(row.channel) !== "Direct")
    ? await loadDistributorCompanies(sql, organizationId)
    : [];
  return rows.map((row) => {
    const channel = str(row.channel) as BuysThroughChannel;
    const partner = str(row.partner);
    return {
      channel,
      partner,
      distributor: channelDistributor(channel, partner, companies),
      revenue: num(row.revenue),
      orders: num(row.orders),
      lastOrder: dateOnly(row.last_order),
    };
  });
}

/** Distributor companies a channel can link to: the configured DSD partners, KEHE, and UNFI. */
async function loadDistributorCompanies(sql: Sql, organizationId: string): Promise<DistributorCompany[]> {
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name, a.external_id AS hubspot_id, ${hubspotTypeSql("h", "a")} AS hubspot_type
       FROM accounts a
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND (a.external_id = ANY($2::text[]) OR lower(a.name) LIKE '%kehe%' OR lower(a.name) LIKE '%unfi%')
       ORDER BY a.name, a.id`,
      [organizationId, DSD_PARTNER_CONFIG.map((entry) => entry.companyId)],
    ),
  );
  // Only companies with a distributor Type have a distributor page.
  return rows.flatMap((row) => {
    const status = distributorStatusFromType(blank(row.hubspot_type));
    return status ? [{ id: str(row.id), name: str(row.name), hubspotId: str(row.hubspot_id), status }] : [];
  });
}

/** getLocation(id): one store with its orders, SKUs, contacts, and the account it belongs to. */
export function getLocation(id: string, scope: DirectoryScope): Promise<Loaded<LocationDetail>> {
  if (!isUuid(id)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<LocationDetail>(async (sql, organizationId) => {
    const found = await resolveRoot(sql, organizationId, id);
    if (!found) return { state: "not-found" };
    const ctes = buildCtes({ organizationId, scope, locationId: found.id });
    const rows = asRows(
      await sql.query(`${ctes.text} SELECT row_to_json(x) AS row FROM loc_rows x LIMIT 1`, ctes.params),
    );
    const orderedRow = rows[0]?.row as Record<string, unknown> | undefined;
    const location = orderedRow
      ? toLocationRow(orderedRow)
      : await loadUnorderedLocation(sql, organizationId, found.id, found.rootId, scope);
    if (!location) return { state: "not-found" };
    const [account, extras, channels, fill] = await Promise.all([
      loadAccountWithLocations(sql, organizationId, scope, found.rootId, false).then((value) => value.account),
      loadExtras(sql, organizationId, scope, {
        locationId: found.id,
        contactCompanyIds: location.hubspotId ? [location.hubspotId] : [],
      }),
      loadChannels(sql, organizationId, scope, { locationId: found.id }),
      loadStoreFill(sql, organizationId, scope, found.id),
    ]);
    return { state: "ready", data: { location, account, channels, fill, extras, scope } };
  });
}

/** KEHE fill for one store: the same orders, region, and report weeks as the Stock Status / Fill Rates page. */
async function loadStoreFill(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  locationId: string,
): Promise<LocationDetail["fill"]> {
  const params: unknown[] = [organizationId, locationId];
  const region = storeRegionSql(scope.region, params);
  const window = windowSql("o.report_week", scope.from, scope.to, (value) => {
    params.push(value);
    return `$${params.length}`;
  });
  const row = asRows(
    await sql.query(
      `SELECT COALESCE(SUM(o.product_ordered), 0) AS ordered, COALESCE(SUM(o.product_shipped), 0) AS shipped
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1 AND o.account_id = $2::uuid AND ${keheFillOrderSql("o")} ${region} AND ${window}`,
      params,
    ),
  )[0];
  const ordered = num(row?.ordered);
  const shipped = num(row?.shipped);
  return ordered > 0 ? { ordered, shipped, pct: round1((shipped / ordered) * 100) } : null;
}

async function loadAccountWithLocations(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  rootId: string,
  withLocations = true,
): Promise<{ account: AccountRow | null; locations: AccountLocationRow[] }> {
  const ctes = buildCtes({ organizationId, scope, rootId });
  const result = asRows(
    await sql.query(
      `${ctes.text}
       SELECT json_build_object(
         'account', (SELECT row_to_json(x) FROM acct_rows x LIMIT 1),
         'locations', (SELECT COALESCE(json_agg(row_to_json(l) ORDER BY l.period_revenue DESC, l.name), '[]'::json) FROM loc_rows l)
       ) AS result`,
      ctes.params,
    ),
  )[0]?.result as { account?: Record<string, unknown> | null; locations?: Record<string, unknown>[] } | undefined;

  const ordered = (result?.locations ?? []).map(toLocationRow);
  const accountRow = result?.account
    ? toAccountRow(result.account)
    : await loadUnorderedAccount(sql, organizationId, scope, rootId);
  if (!accountRow || !withLocations) return { account: accountRow, locations: ordered };

  const seen = new Set(ordered.map((row) => row.id));
  const idle = (await loadChildren(sql, organizationId, scope, rootId)).filter((row) => !seen.has(row.id));
  return { account: accountRow, locations: [...ordered, ...idle] };
}

/** HubSpot companies under the account that have no retailer order. Never-ordered stores still count as locations. */
async function loadChildren(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  rootId: string,
): Promise<AccountLocationRow[]> {
  const params: unknown[] = [organizationId, rootId];
  const region = storeRegionSql(scope.region, params, "c");
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
       SELECT c.id::text AS id, c.name, c.address, NULLIF(c.state_code, '') AS state, c.external_id AS hubspot_id,
              NULLIF(btrim(c.owner_name), '') AS owner,
              ${industrySql("h", "c")} AS industry,
              ${hubspotTypeSql("h", "c")} AS hubspot_type,
              CASE WHEN ${storedStatusKeySql(hubspotTypeSql("h", "c"))} = 'past' THEN 'past' END AS status,
              r.id::text AS account_id, r.name AS account_name,
              true AS has_parent_account, false AS no_parent_record, false AS has_ordered
       FROM accounts c
       JOIN accounts r ON r.id = $2::uuid
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || c.external_id
       WHERE c.organization_id = $1
         AND c.source = 'hubspot'
         AND c.parent_account_id IS NOT NULL
         AND ${accountRootSql("c")} = $2::uuid
         AND c.id <> $2::uuid
         ${region}
       ORDER BY c.name`,
      params,
    ),
  );
  return rows.map((row) => ({ ...toLocationRow({ ...row, keys: [] }), hasOrdered: false }));
}

async function loadUnorderedAccount(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  rootId: string,
): Promise<AccountRow | null> {
  const params: unknown[] = [organizationId, rootId];
  const region = storeRegionSql(scope.region, params, "c");
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
       SELECT r.id::text AS id, r.name, r.external_id AS hubspot_id,
              ${industrySql("h", "r")} AS industry,
              ${hubspotTypeSql("h", "r")} AS hubspot_type,
              CASE WHEN ${storedStatusKeySql(hubspotTypeSql("h", "r"))} = 'past' THEN 'past' END AS status,
              NULLIF(btrim(r.owner_name), '') AS owner,
              NULLIF(r.state_code, '') AS state_code,
              (SELECT COUNT(*) FROM accounts c
                WHERE c.organization_id = $1 AND c.parent_account_id IS NOT NULL
                  AND ${accountRootSql("c")} = r.id AND c.id <> r.id ${region})::int AS child_locations
       FROM accounts r
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || r.external_id
       WHERE r.id = $2::uuid AND r.organization_id = $1 AND r.source = 'hubspot'`,
      params,
    ),
  );
  const row = rows[0];
  if (!row) return null;
  return toAccountRow({
    ...row,
    total_locations: Number(row.child_locations ?? 0),
    ordering_locations: 0,
    states: blank(row.state_code) ? [str(row.state_code)] : [],
    keys: [],
  });
}

async function loadUnorderedLocation(
  sql: Sql,
  organizationId: string,
  id: string,
  rootId: string,
  scope: DirectoryScope,
): Promise<AccountLocationRow | null> {
  // A store of a self-distribution chain shows the chain's run rate ÷ its active stores, as on the Retailer Map.
  const chainRate = queryChainStoreRunRateRow(sql, organizationId, scope.region, scope.asOf, rootId);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT c.id::text AS id, c.name, c.address, NULLIF(c.state_code, '') AS state, c.external_id AS hubspot_id,
              NULLIF(btrim(c.owner_name), '') AS owner,
              ${industrySql("h", "c")} AS industry,
              ${hubspotTypeSql("h", "c")} AS hubspot_type,
              CASE WHEN ${storedStatusKeySql(hubspotTypeSql("h", "c"))} = 'past' THEN 'past' END AS status,
              r.id::text AS account_id, r.name AS account_name,
              (c.id <> r.id) AS has_parent_account, (c.parent_account_id IS NULL AND NULLIF(btrim(c.chain_name), '') IS NOT NULL) AS no_parent_record, false AS has_ordered
       FROM accounts c
       JOIN accounts r ON r.id = $3::uuid
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || c.external_id
       WHERE c.id = $2::uuid AND c.organization_id = $1 AND c.source = 'hubspot'`,
      [organizationId, id, rootId],
    ),
  );
  const row = rows[0];
  const rate = await chainRate;
  return row ? { ...toLocationRow({ ...row, ...(rate ?? {}), keys: [] }), hasOrdered: false } : null;
}
