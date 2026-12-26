import { updateTag } from "next/cache";
import { after } from "next/server";
import { refreshHubSpotReference } from "@/lib/activity/reference";
import {
  readGenerationState,
  publishGeneration,
  publishNewGeneration,
  startGeneration,
  withGeneration,
} from "@/lib/data-generation";
import { buildOverdue, refreshTarget, shouldPublish } from "@/lib/data-generation-model";
import { ensureSchema, getSql, leiloOrganizationId, type Sql } from "@/lib/db";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { refreshPlaceGeocodes } from "@/lib/dsd/place-geocodes";
import { warmGoals } from "@/lib/goals/warm";
import { loadRetailerMap } from "@/lib/retailer-map-load";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { clearSalesReports, SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { forgetSyncStatus } from "@/lib/sources/hubspot-last-sync";
import { warmSearch } from "@/lib/search/global-search-load";
import { chartScope, loadCharts } from "@/lib/charts/load";
import { distributorVelocityScope } from "@/lib/directory/distributors";
import { parseDirectoryFilters, parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";
import { getAccounts, getDistributors, getLocations } from "@/lib/directory/shared";
import { loadIssuePreview } from "@/lib/data-issues/detect";
import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { applyFitAfterSync, readAppliedFit } from "@/lib/product-fit/load";
import { loadDcSupply } from "@/lib/supply/dc-supply-load";
import { loadWeeksOfSupply } from "@/lib/supply/load";
import { loadRepSnapshot } from "@/lib/reps/load";
import { loadDirectHero, loadDirectRest } from "@/lib/sources/direct-overview";
import { loadDsdHero, loadDsdRest } from "@/lib/sources/dsd-overview";
import { loadChainAccounts } from "@/lib/sources/chain-accounts";
import { loadLeads } from "@/lib/sources/leads-overview";
import { loadKeheOverview, loadKeheSalesHero, loadKeheSalesRest } from "@/lib/sources/kehe-overview";
import { loadSalesDataGaps, loadSalesOverviewBelow, loadSalesOverviewHero, loadSalesOverviewTrends } from "@/lib/sources/sales-overview";
import { channelKeys, parseSalesQuery, todayIso, type ChannelKey, type RegionKey } from "@/lib/sources/sales-overview-model";
import { loadUnfiHero, loadUnfiRest } from "@/lib/sources/unfi-overview";

/** The views most people open first, nationwide. Year to date is the default, so it goes first. */
type WarmRange = "ytd" | "mtd" | "qtd" | "all";

/** No new view starts after this much of the 5-minute function limit, which leaves room for the one that is running. */
const LAST_START_MS = 255_000;

/** Outside map lookups (DSD street pins, metro centers) get at most this long per refresh; the rest wait for the next. */
const GEOCODE_MS = 20_000;

/** Lets the new data version reach the shared copy of the version state before the views load. */
const SETTLE_MS = 2_000;

/** A refresh that has not finished after this long was cut off (the function limit is 5 minutes), so another may start. */
const WARM_LEASE_MS = 6 * 60_000;

type Loadable = { state?: string; message?: string };
type WarmView = { name: string; load: () => Promise<Loadable[]> };

export type WarmResult = {
  ok: boolean;
  /** The data version the views were loaded for, and whether pages switched to it. */
  generation?: number;
  published?: boolean;
  warmed: string[];
  failed: string[];
  left: string[];
  ms: number;
};

/**
 * Loads what each page loads, through the same cached functions with the same inputs. Year to date is the default, and
 * the order follows real page views (Speed Insights, Dec 2026): My Accounts, Sales, Accounts, account pages, DSD, UNFI.
 * My Accounts and the account pages also read the Reorder Radar, New Customers and POD gaps results, so those come
 * right after it. The new numbers are published as soon as these are loaded.
 */
function warmViews(now: Date, mapPoints: Promise<void>): WarmView[] {
  const page = (channel: ChannelKey) => ({ name: `${channel} ytd`, load: () => loadPage(channel, "ytd", now) });
  const { scope } = parseDirectoryScope({}, now);
  const today = todayIso(now);
  return [
    { name: "my accounts ytd", load: async () => [await loadRepSnapshot(scope)] },
    { name: "reorder radar", load: async () => [await loadReorderSnapshot(today)] },
    { name: "new customers", load: async () => [await loadNewCustomerSnapshot(today)] },
    // The Product Fit rules are read straight from the database: the shared copy can be 30 seconds old after a sync
    // applied new rules.
    { name: "pod gaps", load: async () => [await loadPodGaps(todayIso(now), await readAppliedFit())] },
    page("all"),
    { name: "accounts", load: async () => [await getAccounts({ scope, filters: parseDirectoryFilters({}, "accounts") })] },
    // The DSD page without its map; the map waits for the map lookups and loads last.
    { name: "dsd ytd", load: () => loadPage("dsd", "ytd", now) },
    page("unfi"),
    page("direct"),
    page("kehe"),
    {
      name: "locations",
      load: async () => [await getLocations({ scope, filters: parseDirectoryFilters({ level: "locations" }, "locations") })],
    },
    { name: "distributors", load: async () => [await getDistributors({ scope, filters: parseDistributorFilters({}) })] },
    { name: "distributor velocity ytd", load: async () => [await loadVelocity(distributorVelocityScope(scope))] },
    { name: "search", load: async () => [await warmSearch()] },
    // Last, after the map lookups have finished: the DSD map is saved for the whole data version.
    {
      name: "dsd map",
      load: async () => {
        await mapPoints;
        return [await loadDsdTerritoryMap()];
      },
    },
  ];
}

/**
 * Loaded after the new numbers are published, so they never hold them back: the other pages people open often, then
 * month to date, quarter to date, All time (the slowest views to build), and California and Southeast year to date.
 */
function laterViews(now: Date): WarmView[] {
  const pages = (range: WarmRange, region: RegionKey = "nationwide") =>
    channelKeys.map((channel) => ({
      name: `${channel} ${range}${region === "nationwide" ? "" : ` ${region}`}`,
      load: () => loadPage(channel, range, now, region),
    }));
  const sales = parseSalesQuery({ channel: "all", range: "ytd" }, now);
  const kehe = parseSalesQuery({ channel: "kehe", range: "ytd" }, now);
  return [
    // Goals first: it takes about 10 seconds to build, so right after the new numbers are published a visitor would
    // otherwise wait for it. It also saves the Dec 31 customer count (Chicago time) that next year is measured from.
    { name: "goals", load: async () => [await warmGoals(now)] },
    {
      name: "data issues",
      load: async () => {
        // The page reads the preview, which is cut from the full report (the CSV, the API and the Needs Attention
        // counts read that), so both load.
        const report = await loadIssuePreview();
        return [report.ok ? { state: "ready" } : { state: "error", message: report.message }];
      },
    },
    {
      name: "needs attention",
      load: async () => {
        const gaps = await loadSalesDataGaps(sales.query, sales.period);
        return [gaps ? { state: "ready" } : { state: "error", message: "The data gaps did not load." }];
      },
    },
    {
      name: "stock status",
      load: async () => [await loadKeheOverview(kehe.query.region, kehe.period, kehe.today)],
    },
    { name: "weeks of supply", load: async () => [await loadWeeksOfSupply(todayIso(now))] },
    { name: "weeks of supply by dc", load: async () => [await loadDcSupply(now)] },
    // The Chain Accounts page uses the UTC day.
    { name: "chain accounts", load: async () => [await loadChainAccounts(now.toISOString().slice(0, 10))] },
    { name: "retailer map", load: async () => [await loadRetailerMap(todayIso(now))] },
    // Lead Gen as it opens. Find New Leads is not loaded: it runs only when someone asks for a report.
    { name: "lead gen", load: async () => [await loadLeads(sales.query.region, sales.period)] },
    ...pages("mtd"),
    { name: "my accounts mtd", load: async () => [await loadRepSnapshot(parseDirectoryScope({ range: "mtd" }, now).scope)] },
    ...pages("qtd"),
    ...pages("all"),
    ...pages("ytd", "california"),
    ...pages("ytd", "southeast"),
  ];
}

function loadPage(channel: ChannelKey, range: WarmRange, now: Date, region: RegionKey = "nationwide"): Promise<Loadable[]> {
  const { query, period, today } = parseSalesQuery({ channel, range, region }, now);
  const utcDay = now.toISOString().slice(0, 10);
  const velocity = () => loadVelocity(velocityScope({ region: query.region, channel, period, today }));
  const charts = () => loadCharts(chartScope({ region: query.region, channel, period, today }));
  switch (channel) {
    case "all":
      return Promise.all([
        loadSalesOverviewHero(query, period, today),
        loadSalesOverviewTrends(query, period, today),
        loadSalesOverviewBelow(query, period, today),
        velocity(),
        charts(),
      ]);
    case "direct":
      return Promise.all([
        loadDirectHero(query.region, period, today),
        loadDirectRest(query.region, period, today),
        velocity(),
        charts(),
      ]);
    case "dsd":
      return Promise.all([
        loadDsdHero(query.region, period, null, utcDay),
        loadDsdRest(query.region, period, null, utcDay),
        // The map is the same for every period and region; warmViews loads it once, after the map lookups.
        velocity(),
        charts(),
      ]);
    case "kehe":
      return Promise.all([
        loadKeheSalesHero(query.region, period, today),
        loadKeheSalesRest(query.region, period, today),
        velocity(),
        charts(),
      ]);
    case "unfi":
      return Promise.all([
        loadUnfiHero(query.region, period, today),
        loadUnfiRest(query.region, period, utcDay),
        velocity(),
        charts(),
      ]);
  }
}

/**
 * What has to be loaded: the views change with the data version, the deploy (each deploy starts with an empty cache)
 * and the day (Pacific for most pages, UTC for DSD and UNFI).
 */
export function warmKey(day: string, utcDay: string, generation: number, deployment: string) {
  return `${deployment}|${day}|${utcDay}|${generation}`;
}

/**
 * Claims the refresh for `key` in the data_generation row. Only one job gets it. Another job may take it over when it
 * was finished with failures (released) or its job was cut off (no finish within WARM_LEASE_MS).
 */
async function claimWarm(sql: Sql, key: string): Promise<boolean> {
  const rows = await sql`
    UPDATE data_generation
    SET warm_key = ${key}, warm_started_at = now(), warm_done = false
    WHERE id = 1 AND (
      warm_key IS DISTINCT FROM ${key}
      OR (NOT warm_done AND warm_started_at < now() - make_interval(secs => ${WARM_LEASE_MS / 1000}))
    )
    RETURNING 1
  `;
  return rows.length > 0;
}

/** Done: later checks skip. Not done: the next check (2 minutes later) finishes the rest; loaded views are only read. */
async function finishWarm(sql: Sql, key: string, done: boolean) {
  await sql`
    UPDATE data_generation
    SET warm_done = ${done}, warm_key = CASE WHEN ${done} THEN warm_key ELSE NULL END
    WHERE id = 1 AND warm_key = ${key}
  `;
}

/** Makes the next check load every view again, for when the shared results were marked stale without a new version. */
async function releaseWarm(sql: Sql) {
  await sql`UPDATE data_generation SET warm_key = NULL, warm_done = false WHERE id = 1`;
}

/**
 * Loads the main sales views and search unless that is already done. One page at a time, so visitors are not slowed.
 *
 * After a sync this loads the new data version while pages keep showing the published one, then publishes it, so every
 * page switches to the new numbers at once and nobody waits for a cold page. A version still loading after
 * MAX_BUILD_MS is published anyway, so a refresh that keeps failing cannot hold back new data for long.
 */
export async function warmSalesViews(startedAt: number): Promise<WarmResult | null> {
  const askedAt = Date.now();
  if (askedAt - startedAt > LAST_START_MS) return null;
  const now = new Date(askedAt);
  // Straight from the database: the shared copy can be up to 30 seconds old, and this job must load the newest version.
  const state = await readGenerationState();
  const generation = refreshTarget(state);
  const overdue = buildOverdue(state, askedAt);
  const sql = getSql();
  if (!sql) return null;
  const deployment = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local";
  const key = warmKey(todayIso(now), now.toISOString().slice(0, 10), generation, deployment);
  const mine = await claimWarm(sql, key);
  if (!mine && !overdue) return null;

  const result: WarmResult = { ok: true, generation, published: false, warmed: [], failed: [], left: [], ms: 0 };
  // Map lookups run beside the first views (they mostly wait on the outside geocoders, not the database), so they do
  // not hold back the new numbers. The DSD view, last before publishing, waits for them.
  const geocoding = mine ? refreshGeocodes(sql, result) : Promise.resolve();
  if (mine) await withGeneration(generation, () => loadViews(warmViews(now, geocoding), startedAt, result));
  await geocoding;
  const coreLoaded = mine && result.failed.length === 0 && result.left.length === 0;
  if (state.building != null && shouldPublish(state, coreLoaded, Date.now())) {
    result.published = await publishGeneration(sql, state.building);
  }
  if (coreLoaded) {
    const failedBefore = result.failed.length;
    await withGeneration(generation, () => loadViews(laterViews(now), startedAt, result));
    // A later view that fails is left for visitors to load; one that ran out of time is loaded by the next check.
    result.failed.splice(failedBefore);
  }
  // HubSpot being down must not hold back new numbers, so this runs after they are published. A failure is retried.
  if (mine) await refreshReference(result, startedAt);
  result.ms = Date.now() - askedAt;
  result.ok = result.failed.length === 0 && result.left.length === 0;
  if (mine) await finishWarm(sql, key, result.ok);
  return result;
}

/** One view at a time, so visitors are not slowed. A view not started before LAST_START_MS is left for the next check. */
async function loadViews(views: WarmView[], startedAt: number, result: WarmResult) {
  for (const view of views) {
    if (Date.now() - startedAt > LAST_START_MS) {
      result.left.push(view.name);
      continue;
    }
    const bands = await view.load().catch((error: unknown): Loadable[] => [{ state: "error", message: String(error) }]);
    const ok = bands.every((band) => band.state === "ready");
    (ok ? result.warmed : result.failed).push(view.name);
  }
}

/**
 * Map points from outside geocoders, stored so the DSD pages never call them while loading (place-geocodes.ts). After
 * the first run only new or changed places are looked up, so this is two quick queries. A failure keeps what is stored.
 */
async function refreshGeocodes(sql: Sql, result: WarmResult) {
  try {
    await ensureSchema();
    const lookups = await refreshPlaceGeocodes(sql, await leiloOrganizationId(sql), Date.now() + GEOCODE_MS);
    if (lookups) result.warmed.push(`map lookups (${lookups})`);
  } catch (error) {
    console.error("Could not refresh the stored map lookups.", error);
  }
}

/**
 * HubSpot owners and call outcomes for My Accounts, Admin > Users and the activity forms. Read with the sync token
 * here, after every sync and deploy, so no page has to ask HubSpot. A failure keeps the copy from before.
 */
async function refreshReference(result: WarmResult, startedAt: number) {
  const sql = getSql();
  const token = hubspotAccessToken();
  if (!sql || !token) return;
  // Left for the next check when the job is near its time limit.
  if (Date.now() - startedAt > LAST_START_MS) {
    result.left.push("HubSpot owners");
    return;
  }
  try {
    const organizationId = await leiloOrganizationId(sql);
    // Owners rarely change: once an hour is enough, and a retry every 2 minutes does not ask HubSpot every time.
    const [fresh] = await sql`
      SELECT 1 FROM hubspot_reference
      WHERE organization_id = ${organizationId} AND kind = 'owner' AND updated_at > now() - interval '1 hour'
      LIMIT 1
    `;
    if (fresh) return;
    const saved = await refreshHubSpotReference(sql, organizationId, token);
    if (saved.owners > 0) {
      result.warmed.push("HubSpot owners");
      return;
    }
    throw new Error("HubSpot did not return the full owner list.");
  } catch (error) {
    // Not a view: the saved copy stays, and the next sync or deploy tries again. Retrying every 2 minutes would only
    // keep asking HubSpot while it is down.
    console.error("Could not refresh the HubSpot owner list.", error);
  }
}

/**
 * Call from a sync cron's `finally`, also when the sync failed: a failed sync can have saved some rows.
 * Starts a new data version and loads it in the same function, after the sync has answered. Pages keep the previous
 * numbers until it is loaded. If the version cannot be started, the shared results are marked stale instead: each is
 * then served once more while it reloads.
 */
export async function refreshAfterSync(startedAt: number) {
  forgetSyncStatus();
  try {
    const sql = getSql();
    if (!sql) throw new Error("DATABASE_URL is not set.");
    await startGeneration(sql);
    // Product Fit rule changes saved since the last "Recalculate now" take effect with the new data.
    await applyFitAfterSync(sql);
  } catch (error) {
    console.error("Could not start a new data version, so the shared results are marked stale.", error);
    clearSalesReports();
    const sql = getSql();
    if (sql) await releaseWarm(sql).catch(() => undefined);
  }
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    logWarm("after sync", await warmSalesViews(startedAt));
  });
}

export function logWarm(reason: string, result: WarmResult | null) {
  if (!result) return;
  const rest = [...result.failed.map((name) => `failed: ${name}`), ...result.left.map((name) => `left: ${name}`)];
  const version = result.generation == null ? "" : ` for data version ${result.generation}${result.published ? " (published)" : ""}`;
  console.log(
    `Sales views loaded ${reason}${version}: ${result.warmed.length} in ${result.ms} ms${rest.length ? ` (${rest.join(", ")})` : ""}`,
  );
}

/**
 * For the Sync button and file imports: the person who clicked sees the new numbers on their next page, as before.
 * Pages read a new data version at once; the check every 2 minutes then loads its most-used views.
 */
export async function publishAfterManualSync() {
  forgetSyncStatus();
  try {
    const sql = getSql();
    if (!sql) throw new Error("DATABASE_URL is not set.");
    await publishNewGeneration(sql);
    await applyFitAfterSync(sql);
  } catch (error) {
    console.error("Could not publish a new data version, so the shared results are cleared.", error);
    updateTag(SALES_REPORTS_TAG);
  }
}
