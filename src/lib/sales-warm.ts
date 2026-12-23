import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { after } from "next/server";
import { refreshHubSpotReference } from "@/lib/activity/reference";
import { getSql, leiloOrganizationId } from "@/lib/db";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { warmSearch } from "@/lib/search/global-search-load";
import { chartScope, loadCharts } from "@/lib/charts/load";
import { distributorVelocityScope } from "@/lib/directory/distributors";
import { parseDirectoryScope } from "@/lib/directory/params";
import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { loadRepSnapshot } from "@/lib/reps/load";
import { loadDirectHero, loadDirectRest } from "@/lib/sources/direct-overview";
import { loadDsdHero, loadDsdRest } from "@/lib/sources/dsd-overview";
import { loadKeheSalesHero, loadKeheSalesRest } from "@/lib/sources/kehe-overview";
import { loadSalesOverviewBelow, loadSalesOverviewHero, loadSalesOverviewTrends } from "@/lib/sources/sales-overview";
import { channelKeys, parseSalesQuery, todayIso, type ChannelKey } from "@/lib/sources/sales-overview-model";
import { loadUnfiHero, loadUnfiRest } from "@/lib/sources/unfi-overview";

/** Nationwide only: the views most people open first. Year to date is the default, so it goes first. */
type WarmRange = "ytd" | "mtd";

/** No new view starts after this much of the 5-minute function limit, which leaves room for the one that is running. */
const LAST_START_MS = 255_000;

/** Lets the cleared tag reach the cache before anything new is saved, or the new copies would count as cleared too. */
const SETTLE_MS = 2_000;

const WARM_TAG = "sales-warm";

type Loadable = { state?: string; message?: string };
type WarmView = { name: string; load: () => Promise<Loadable[]> };

export type WarmResult = { ok: boolean; warmed: string[]; failed: string[]; left: string[]; ms: number };

/** Loads what each page loads, through the same cached functions with the same inputs. */
function warmViews(now: Date): WarmView[] {
  const pages = (range: WarmRange) =>
    channelKeys.map((channel) => ({ name: `${channel} ${range}`, load: () => loadPage(channel, range, now) }));
  return [
    ...pages("ytd"),
    { name: "reorder radar", load: async () => [await loadReorderSnapshot(todayIso(now))] },
    { name: "new customers", load: async () => [await loadNewCustomerSnapshot(todayIso(now))] },
    { name: "my accounts ytd", load: async () => [await loadRepSnapshot(parseDirectoryScope({}, now).scope)] },
    {
      name: "distributor velocity ytd",
      load: async () => [await loadVelocity(distributorVelocityScope(parseDirectoryScope({}, now).scope))],
    },
    { name: "search", load: async () => [await warmSearch()] },
    ...pages("mtd"),
    { name: "my accounts mtd", load: async () => [await loadRepSnapshot(parseDirectoryScope({ range: "mtd" }, now).scope)] },
  ];
}

function loadPage(channel: ChannelKey, range: WarmRange, now: Date): Promise<Loadable[]> {
  const { query, period, today } = parseSalesQuery({ channel, range }, now);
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
        loadDsdTerritoryMap(),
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
 * Remembers that the views were loaded. It goes missing when a sync clears the sales results, when a new deploy starts
 * with an empty cache, and when the day changes (Pacific for most pages, UTC for DSD and UNFI). The first caller after
 * that creates it, sees its own time come back, and does the loading; anyone else skips.
 */
async function warmMarker(day: string, utcDay: string): Promise<{ day: string; utcDay: string; at: number }> {
  "use cache: remote";
  cacheLife("days");
  cacheTag(SALES_REPORTS_TAG, WARM_TAG);
  return { day, utcDay, at: Date.now() };
}

/** Loads the main sales views and search unless that is already done. One page at a time, so visitors are not slowed. */
export async function warmSalesViews(startedAt: number): Promise<WarmResult | null> {
  const askedAt = Date.now();
  if (askedAt - startedAt > LAST_START_MS) return null;
  const now = new Date(askedAt);
  const marker = await warmMarker(todayIso(now), now.toISOString().slice(0, 10));
  if (marker.at < askedAt) return null;

  const result: WarmResult = { ok: true, warmed: [], failed: [], left: [], ms: 0 };
  await refreshReference(result);
  for (const view of warmViews(now)) {
    if (Date.now() - startedAt > LAST_START_MS) {
      result.left.push(view.name);
      continue;
    }
    const bands = await view.load().catch((error: unknown): Loadable[] => [{ state: "error", message: String(error) }]);
    const ok = bands.every((band) => band.state === "ready");
    (ok ? result.warmed : result.failed).push(view.name);
  }
  result.ms = Date.now() - askedAt;
  result.ok = result.failed.length === 0 && result.left.length === 0;
  // Forget the marker so the next check finishes the rest. Views already loaded are only read then.
  if (!result.ok) revalidateTag(WARM_TAG, { expire: 0 });
  return result;
}

/**
 * HubSpot owners and call outcomes for My Accounts, Admin > Users and the activity forms. Read with the sync token
 * here, after every sync and deploy, so no page has to ask HubSpot. A failure keeps the copy from before.
 */
async function refreshReference(result: WarmResult) {
  const sql = getSql();
  const token = hubspotAccessToken();
  if (!sql || !token) return;
  try {
    await refreshHubSpotReference(sql, await leiloOrganizationId(sql), token);
    result.warmed.push("HubSpot owners");
  } catch {
    result.failed.push("HubSpot owners");
  }
}

/** Call from a sync cron after `clearSalesReports`. Runs in the same function, after the sync has answered. */
export function warmAfterSync(startedAt: number) {
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    logWarm("after sync", await warmSalesViews(startedAt));
  });
}

export function logWarm(reason: string, result: WarmResult | null) {
  if (!result) return;
  const rest = [...result.failed.map((name) => `failed: ${name}`), ...result.left.map((name) => `left: ${name}`)];
  console.log(`Sales views loaded ${reason}: ${result.warmed.length} in ${result.ms} ms${rest.length ? ` (${rest.join(", ")})` : ""}`);
}
