import { PRODUCT_PODS } from "@/config/sku-pods";
import { canPodText, formatCount, mixPodText } from "@/components/directory/format";
import type { Sql } from "@/lib/db";
import { asRows, num, str, withDirectoryDb } from "@/lib/directory/db-access";
import { getDistributors } from "@/lib/directory/distributors";
import { accountHref, distributorHref, locationHref } from "@/lib/directory/links";
import { parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";
import { toAccountRow, toLocationRow } from "@/lib/directory/rows";
import { buildCtes, hasTextSql } from "@/lib/directory/sql";
import {
  DIRECTORY_STATUS_LABELS,
  DISTRIBUTOR_KIND_LABELS,
  DISTRIBUTOR_STATUS_LABELS,
  type AccountRow,
  type DirectoryScope,
  type DistributorRow,
  type LocationRow,
  type Loaded,
} from "@/lib/directory/types";
import { addDays } from "@/lib/sources/sales-overview-model";
import {
  SEARCH_GROUP_LABELS,
  SEARCH_GROUP_LIMIT,
  SEARCH_ORDER,
  rankByName,
  type SearchGroup,
  type SearchHit,
  type SearchKind,
  type SearchResult,
} from "@/lib/search/model";

/** Crosswalk rows that are not products are never results. */
const NON_PRODUCT = "Non-product";

/** A result plus the text it is matched on (lower case), the same fields its full list searches. */
export type IndexEntry = SearchHit & { text: string };

/** Distributors and Master SKUs are short lists, so they are kept whole. Accounts and locations are queried by match. */
export type SearchShortLists = Record<"distributor" | "sku", IndexEntry[]>;

/** Every match of one kind, and the facts for the few that are shown. */
export type Matches = { total: number; hits: SearchHit[] };

export type CompanyMatches = Record<"account" | "location", Matches>;

/**
 * Every distributor from the same loader as its list (nationwide, year to date), so status and PODs match the list, plus
 * the Master SKUs on the SKU crosswalk sheet. Cached by the caller.
 */
export async function buildShortLists(now = new Date()): Promise<Loaded<SearchShortLists>> {
  const { scope } = parseDirectoryScope({}, now);
  const [distributors, skus] = await Promise.all([
    getDistributors({ scope, filters: { ...parseDistributorFilters({}), pageSize: 1_000_000 } }),
    loadSkus(scope),
  ]);
  if (distributors.state !== "ready") return failed(distributors);
  if (skus.state !== "ready") return failed(skus);
  return {
    state: "ready",
    data: {
      distributor: distributors.data.rows.map((row) => ({ ...distributorHit(row), text: lower(row.name, row.territory) })),
      sku: skus.data,
    },
  };
}

/**
 * Accounts and locations that have ordered and match, in their lists' default order (year-to-date revenue, then name).
 * Reads names first, then works out status and PODs, with the lists' own SQL, only for the rows that are shown.
 * `query` is trimmed and at least `SEARCH_MIN_LENGTH` long.
 */
export function findCompanies(query: string, now = new Date()): Promise<Loaded<CompanyMatches>> {
  const { scope } = parseDirectoryScope({}, now);
  return withDirectoryDb(async (sql, organizationId) => {
    const found = await matchCompanies(sql, organizationId, scope, query);
    const top = (rows: NameMatch[]) => rankByName(rows, query).slice(0, SEARCH_GROUP_LIMIT).map((row) => row.id);
    const rootIds = top(found.account);
    const locationIds = top(found.location);
    const facts = await companyFacts(sql, organizationId, scope, rootIds, locationIds);
    return {
      state: "ready",
      data: {
        account: { total: found.account.length, hits: inOrder(rootIds, facts.accounts.map(accountHit)) },
        location: { total: found.location.length, hits: inOrder(locationIds, facts.locations.map(locationHit)) },
      },
    };
  });
}

type NameMatch = { id: string; title: string };

async function matchCompanies(sql: Sql, organizationId: string, scope: DirectoryScope, query: string) {
  const ctes = buildCtes({ organizationId, scope, matching: query.toLowerCase() });
  const slot = ctes.bind(query.toLowerCase());
  const list = (from: string, where: string) =>
    `(SELECT COALESCE(json_agg(json_build_array(x.id, x.name) ORDER BY x.revenue DESC NULLS LAST, lower(x.name), x.id), '[]'::json)
      FROM (${from}) x ${where})`;
  const row = asRows(
    await sql.query(
      `${ctes.text}
       SELECT ${list(
         `SELECT r.id, r.name, SUM(l.period_revenue) AS revenue
           FROM loc l JOIN accounts r ON r.id = l.root_id GROUP BY r.id, r.name`,
         `WHERE ${hasTextSql("x.name", slot, "Unnamed account")}`,
       )} AS account,
       ${list(`SELECT a.id, a.name, l.period_revenue AS revenue FROM loc l JOIN accounts a ON a.id = l.loc_id`, "")} AS location`,
      ctes.params,
    ),
  )[0];
  const named = (value: unknown, blank: string): NameMatch[] =>
    Array.isArray(value) ? value.map(([id, name]) => ({ id: str(id), title: str(name) || blank })) : [];
  return { account: named(row?.account, "Unnamed account"), location: named(row?.location, "Unnamed location") };
}

async function companyFacts(sql: Sql, organizationId: string, scope: DirectoryScope, rootIds: string[], locationIds: string[]) {
  if (!rootIds.length && !locationIds.length) return { accounts: [], locations: [] };
  const ctes = buildCtes({ organizationId, scope, only: { rootIds, locationIds } });
  const row = asRows(
    await sql.query(
      `${ctes.text}
       SELECT (SELECT json_agg(row_to_json(x)) FROM acct_rows x WHERE x.id = ANY(${ctes.bind(rootIds)}::uuid[])) AS accounts,
              (SELECT json_agg(row_to_json(x)) FROM loc_rows x WHERE x.id = ANY(${ctes.bind(locationIds)}::uuid[])) AS locations`,
      ctes.params,
    ),
  )[0];
  return { accounts: asRows(row?.accounts).map(toAccountRow), locations: asRows(row?.locations).map(toLocationRow) };
}

function inOrder(ids: string[], hits: SearchHit[]) {
  const byId = new Map(hits.map((hit) => [hit.id, hit]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

function failed(result: Loaded<unknown>): Loaded<never> {
  if (result.state === "no-database") return { state: "no-database" };
  return { state: "error", message: result.state === "error" ? result.message : "Search could not load." };
}

/** What a search runs on: trimmed, at most 100 letters. */
export function searchQuery(raw: string) {
  return raw.trim().slice(0, 100);
}

/** Matches like each list's own search (the whole query as typed, anywhere in the text), best name matches first. */
export function matchEntries(entries: IndexEntry[], query: string): Matches {
  const needle = query.toLowerCase();
  const matches = entries.filter((entry) => entry.text.includes(needle));
  return { total: matches.length, hits: rankByName(matches, query).slice(0, SEARCH_GROUP_LIMIT).map(toHit) };
}

export function searchResult(query: string, matches: Record<SearchKind, Matches>): SearchResult {
  const groups = SEARCH_ORDER.map(
    (kind): SearchGroup => ({ kind, label: SEARCH_GROUP_LABELS[kind], ...matches[kind], moreHref: moreHref(kind, query) }),
  );
  return { ok: true, query, groups: groups.filter((group) => group.total > 0) };
}

function toHit(entry: IndexEntry): SearchHit {
  return { kind: entry.kind, id: entry.id, title: entry.title, href: entry.href, detail: entry.detail, pods: entry.pods };
}

function lower(...values: (string | null | undefined)[]) {
  return values.filter(Boolean).join(" \n ").toLowerCase();
}

export function moreHref(kind: SearchKind, query: string) {
  const q = encodeURIComponent(query);
  if (kind === "account") return `/accounts?q=${q}`;
  if (kind === "location") return `/accounts?level=locations&q=${q}`;
  if (kind === "distributor") return `/distributors?q=${q}`;
  return `/skus?q=${q}`;
}

function podFacts(row: Parameters<typeof canPodText>[0]) {
  return [
    `Can PODs ${canPodText(row)}`,
    `Kava powder PODs ${mixPodText(row)}`,
    `Kava extract PODs ${formatCount(row.extractPods)}`,
    `Kava flakes PODs ${formatCount(row.flakesPods)}`,
  ];
}

function accountHit(row: AccountRow): SearchHit {
  return {
    kind: "account",
    id: row.id,
    title: row.name,
    href: accountHref(row.id),
    detail: compact([
      row.isMultiLocation
        ? `${row.orderingLocations.toLocaleString()} of ${row.totalLocations.toLocaleString()} locations ordering`
        : "Single store",
      row.industryType,
      row.status ? DIRECTORY_STATUS_LABELS[row.status] : null,
    ]),
    pods: podFacts(row),
  };
}

function locationHit(row: LocationRow): SearchHit {
  return {
    kind: "location",
    id: row.id,
    title: row.name,
    href: locationHref(row.id),
    detail: compact([
      row.hasParentAccount ? `Part of ${row.accountName}` : null,
      row.state,
      row.industryType,
      row.status ? DIRECTORY_STATUS_LABELS[row.status] : null,
    ]),
    pods: podFacts(row),
  };
}

function distributorHit(row: DistributorRow): SearchHit {
  return {
    kind: "distributor",
    id: row.id,
    title: row.name,
    href: distributorHref(row.id),
    detail: compact([
      DISTRIBUTOR_KIND_LABELS[row.kind],
      DISTRIBUTOR_STATUS_LABELS[row.status],
      stateList(row.states),
      `${row.locationsServed.toLocaleString()} locations served`,
    ]),
    pods: podFacts(row),
  };
}

/** Every Master SKU on the crosswalk except non-product rows, with how many locations bought it in the last 90 days. */
function loadSkus(scope: DirectoryScope): Promise<Loaded<IndexEntry[]>> {
  return withDirectoryDb(async (sql, organizationId) => {
    const ctes = buildCtes({ organizationId, scope });
    const d90 = ctes.bind(addDays(scope.asOf, -90));
    const nonProduct = ctes.bind(NON_PRODUCT);
    const pricelist = asRows(
      await sql.query(`SELECT DISTINCT description FROM sku_catalog WHERE organization_id = $1`, [organizationId]),
    ).map((row) => str(row.description).toLowerCase());
    const rows = asRows(
      await sql.query(
        `${ctes.text},
         carried AS (
           SELECT master_sku, COUNT(DISTINCT loc_id)::int AS locations
           FROM pod_line
           WHERE ship_date > ${d90}::date AND ship_date <= ${ctes.asOfSlot}::date
           GROUP BY master_sku
         )
         SELECT r.master_sku, r.product_type, r.format, r.status, r.pod_type,
                array_to_string(r.pod_flavors, ', ') AS flavors, COALESCE(c.locations, 0) AS locations
         FROM sku_crosswalk_skus r
         LEFT JOIN carried c ON c.master_sku = r.master_sku
         WHERE r.organization_id = $1 AND r.status <> ${nonProduct}
         ORDER BY r.position, r.master_sku`,
        ctes.params,
      ),
    );
    return {
      state: "ready",
      data: rows.map((row) => ({
        ...skuHit(row, pricelist),
        text: lower(str(row.master_sku), str(row.flavors), str(row.product_type), str(row.format), str(row.status)),
      })),
    };
  });
}

function skuHit(row: Record<string, unknown>, pricelist: string[]): SearchHit {
  const name = str(row.master_sku);
  const flavors = str(row.flavors);
  const podType = str(row.pod_type);
  const locations = num(row.locations);
  const term = skuSearchTerm(str(row.format), flavors);
  const listed = term !== null && pricelist.some((description) => description.includes(term.toLowerCase()));
  return {
    kind: "sku",
    id: name,
    title: name,
    href: listed ? `/skus?q=${encodeURIComponent(term)}` : "/skus",
    detail: compact([
      str(row.product_type),
      str(row.status) || null,
      `${locations.toLocaleString()} locations bought it in the last 90 days`,
      listed ? null : "Not on the current pricelist",
    ]),
    pods: flavors
      ? [`${podType === "Drink mix" ? "Kava powder" : "Can"} ${flavors.includes(",") ? "PODs" : "POD"}: ${flavors}`]
      : productPod(str(row.product_type)),
  };
}

/**
 * The SKU info page lists the pricelist ("Leilo Kava Tonic, Pina Colada (4-Pack)", "Leilo Kava Powder, Berry Sticks"),
 * whose names differ from the crosswalk. A one-flavor can, 4-pack or drink-mix stick is found there by this text;
 * anything else has no pricelist line.
 */
/** Kava Extract and Kava Flakes SKUs each count one POD per location that buys them. */
function productPod(productType: string) {
  if (productType === PRODUCT_PODS.extract) return ["Kava extract POD: one per location"];
  if (productType === PRODUCT_PODS.flakes) return ["Kava flakes POD: one per location"];
  return ["Not a POD"];
}

export function skuSearchTerm(format: string, flavors: string) {
  if (!flavors || flavors.includes(",")) return null;
  if (format === "4-Pack") return `${flavors} (4-Pack)`;
  if (format === "Drink Mix Stick") return `${flavors} Sticks`;
  if (format === "Single Can") return flavors;
  return null;
}

function stateList(states: string[]) {
  if (!states.length) return null;
  if (states.length <= 4) return states.join(", ");
  return `${states.slice(0, 3).join(", ")} +${states.length - 3} more`;
}

function compact(values: (string | null | undefined)[]) {
  return values.map((value) => value?.trim()).filter((value): value is string => Boolean(value));
}
