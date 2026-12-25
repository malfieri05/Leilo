/* Runs one group of the number snapshot and writes every result to a JSON file.
 * Usage (save.mjs runs this for you): tsx -r hook.cjs groups.cjs <code root> <out.json> <group>
 * "Today" is pinned to SNAPSHOT_TODAY (default 2026-12-21, 16:00 UTC) so two snapshots taken hours apart compare;
 * the data itself still changes with every sync, so compare snapshots taken between the same two syncs. */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");

const RealDate = Date;
const started = RealDate.now();
const pinned = RealDate.parse(`${process.env.SNAPSHOT_TODAY || "2026-12-21"}T16:00:00Z`);
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length) super(...args);
    else super(pinned + (RealDate.now() - started));
  }
  static now() {
    return RealDate.now();
  }
};

const [, , root, out, group] = process.argv;
const lib = (file) => require(path.join(root, "src/lib", file));
const results = {};
const jobs = [];
const M = lib("sources/sales-overview-model");
const regions = ["nationwide", "california", "southeast"];
const ranges = [
  { range: "ytd" },
  { range: "mtd" },
  { range: "all" },
  { range: "custom", from: "2026-03-01", to: "2026-06-30" },
  { range: "custom", from: "2026-10-01", to: "2026-12-21" },
];
const quarters = [
  { range: "qtd" },
  ...["q1", "q2", "q3", "q4"].map((range) => ({ range })),
  ...["q1", "q2", "q3", "q4"].map((range) => ({ range, year: "2025" })),
  { range: "q4", year: "2024" },
];
const cross = regions.flatMap((region) => ranges.map((r) => ({ region, ...r })));
const quarterCross = regions.flatMap((region) => quarters.map((r) => ({ region, ...r })));
const failed = (v) => v && (v.state === "error" || v.state === "no-database" || v.ok === false);
const add = (name, fn) =>
  jobs.push([
    name,
    async () => {
      const value = await fn();
      const bad = (Array.isArray(value) ? value : [value]).filter(failed);
      if (bad.length) throw new Error(JSON.stringify(bad).slice(0, 300));
      return value;
    },
  ]);

function overview(o, c) {
  const p = M.parseSalesQuery({ ...c, channel: "all" });
  const P = p.period;
  const d = { from: P.from, to: P.to };
  add("ov " + JSON.stringify(c), async () => {
    const v = await Promise.all([
      o.loadSalesOverviewHero(p.query, P, p.today),
      o.loadSalesOverviewTrends(p.query, P, p.today),
      o.loadSalesOverviewBelow(p.query, P, p.today),
    ]);
    if (v[2].listVersion) delete v[2].listVersion;
    if (v[2].retention) delete v[2].retention.listVersion;
    return v;
  });
  add("ovlists " + JSON.stringify(c), () =>
    Promise.all([
      o.loadOverviewDetailRows(p.query.region, d, "location"),
      o.loadOverviewDetailRows(p.query.region, d, "account"),
      o.loadOverviewTierRows(p.query.region, d, p.today),
    ]),
  );
}

function channels(c) {
  const d = lib("sources/direct-overview");
  const s = lib("sources/dsd-overview");
  const k = lib("sources/kehe-overview");
  const u = lib("sources/unfi-overview");
  const p = M.parseSalesQuery(c);
  const P = p.period;
  const r = p.query.region;
  const t = p.today;
  const n = JSON.stringify(c);
  add("direct " + n, () => Promise.all([d.loadDirectHero(r, P, t), d.loadDirectRest(r, P, t)]));
  add("dsd " + n, () => Promise.all([s.loadDsdHero(r, P, null), s.loadDsdRest(r, P, null)]));
  add("unfi " + n, () => Promise.all([u.loadUnfiHero(r, P, t), u.loadUnfiRest(r, P)]));
  add("kehe " + n, () => Promise.all([k.loadKeheSalesHero(r, P, t), k.loadKeheSalesRest(r, P, t)]));
}

const GROUPS = {
  // Sales overview: every region × period, plus the lifetime cohort view.
  async ov() {
    const o = lib("sources/sales-overview");
    for (const c of [...cross, { cohort: "lifetime" }]) overview(o, c);
  },
  // Each channel page (Direct, DSD, KEHE, UNFI), every DSD partner, the DSD map, the Retailer Map.
  async ch() {
    for (const c of cross) channels(c);
    const s = lib("sources/dsd-overview");
    const p0 = M.parseSalesQuery({});
    const { DSD_PARTNER_CONFIG } = require(path.join(root, "src/config/dsd-partners"));
    for (const e of DSD_PARTNER_CONFIG)
      add("dsd partner " + e.slug, () =>
        Promise.all([s.loadDsdHero("nationwide", p0.period, e.slug), s.loadDsdRest("nationwide", p0.period, e.slug)]),
      );
    add("dsd map", () => lib("dsd-territory-map-load").loadDsdTerritoryMap());
    add("retailer map", () => lib("retailer-map-load").loadRetailerMap(process.env.SNAPSHOT_TODAY || "2026-12-21"));
  },
  // Quarters: QTD and Q1 to Q4 (this year, last year, and Q4 two years back) on the overview and channel pages.
  async q() {
    const o = lib("sources/sales-overview");
    for (const c of quarterCross) overview(o, c);
    for (const c of quarterCross.filter((c) => c.range === "qtd" || (c.range === "q2" && c.year === "2025"))) channels(c);
    const D = lib("directory");
    const P = lib("directory/params");
    for (const c of [{ range: "qtd" }, { range: "q2", year: "2025" }, { region: "california", range: "q1" }]) {
      const { scope } = P.parseDirectoryScope(c);
      add("accounts " + JSON.stringify(c), () =>
        D.getAccounts({ scope, filters: { ...P.parseDirectoryFilters({}, "accounts"), pageSize: 1e6 } }),
      );
    }
    const k = lib("sources/kehe-overview");
    for (const c of [{ range: "qtd" }, { range: "q3", year: "2025" }]) {
      const p = M.parseSalesQuery({ ...c, channel: "kehe" });
      add("fill " + JSON.stringify(c), () => k.loadKeheOverview(p.query.region, p.period, p.today, null));
    }
  },
  // KEHE fill rate, stores, chains, channel account lists, Direct activity, follow-ups.
  async fill() {
    const k = lib("sources/kehe-overview");
    const { getSql, leiloOrganizationId } = lib("db");
    const sql = getSql();
    const stores = (
      await sql.query(
        `select account_id::text id from orders where source='hubspot' and direction='through' and ordering_method='KEHE' and report_week is not null group by 1 order by count(*) desc, 1 limit 2`,
      )
    ).map((x) => x.id);
    for (const c of cross) {
      const p = M.parseSalesQuery({ ...c, channel: "kehe" });
      add("fill " + JSON.stringify(c), () => k.loadKeheOverview(p.query.region, p.period, p.today, null));
    }
    const p = M.parseSalesQuery({});
    for (const id of [...stores, "00000000-0000-0000-0000-000000000000"])
      add("fill store " + id, () => k.loadKeheOverview("nationwide", p.period, p.today, id));
    add("chains", async () => lib("sources/chain-accounts").loadChainAccounts(p.today));
    const org = await leiloOrganizationId(sql);
    for (const r of regions) {
      for (const ch of ["KEHE", "UNFI", "DSD"])
        add(`chlist ${ch} ${r}`, () =>
          lib("sources/channel-account-list").loadChannelAccountList(sql, org, ch, r, p.period.from, p.period.to, null),
        );
      for (const days of [30, 90])
        add(`direct act ${r} ${days}`, () =>
          lib("sources/direct-activity-list").loadDirectActivityList(sql, org, r, p.today, "accounts", days),
        );
    }
    add("followups", () => lib("data-issues/follow-up").loadFollowUps(sql, org));
  },
  // Accounts, Locations and Distributors directories, distributor and account detail pages.
  async dir() {
    const D = lib("directory");
    const P = lib("directory/params");
    const all = 1e6;
    for (const c of cross) {
      const { scope } = P.parseDirectoryScope(c);
      const n = JSON.stringify(c);
      add("distributors " + n, () =>
        D.getDistributors({ scope, filters: { ...P.parseDistributorFilters({}), status: ["active", "past", "prospect"], pageSize: all } }),
      );
      if (c.range !== "custom") {
        add("accounts " + n, () => D.getAccounts({ scope, filters: { ...P.parseDirectoryFilters({}, "accounts"), pageSize: all } }));
        add("locations " + n, () => D.getLocations({ scope, filters: { ...P.parseDirectoryFilters({}, "locations"), pageSize: all } }));
      }
    }
    const { scope } = P.parseDirectoryScope({});
    const list = await D.getDistributors({
      scope,
      filters: { ...P.parseDistributorFilters({}), status: ["active", "past", "prospect"], pageSize: all },
    });
    const rows = list.data.rows;
    const pick = [...rows.filter((r) => r.hasThroughData), ...rows.filter((r) => !r.hasThroughData).slice(0, 6)];
    for (const r of pick) add("distributor " + r.name, () => D.getDistributor(r.id, scope));
    const some = pick.filter((r) => r.kind !== "dsd").slice(0, 2).concat(pick.filter((r) => r.kind === "dsd").slice(0, 2));
    for (const c of [{ region: "california" }, { region: "southeast", range: "all" }, { range: "mtd" }])
      for (const r of some) add("distributor " + r.name + JSON.stringify(c), () => D.getDistributor(r.id, P.parseDirectoryScope(c).scope));
    const accounts = await D.getAccounts({ scope, filters: { ...P.parseDirectoryFilters({}, "accounts"), pageSize: 4 } });
    for (const r of accounts.data.rows) add("account " + r.name, () => D.getAccount(r.id, scope));
  },
  // Order drawers on distributor pages.
  async rec() {
    const D = lib("directory");
    const P = lib("directory/params");
    const rec = lib("directory/distributor-records");
    const base = P.parseDirectoryScope({}).scope;
    const list = await D.getDistributors({ scope: base, filters: { ...P.parseDistributorFilters({}), pageSize: 1e6 } });
    const big = list.data.rows.filter((r) => r.hasThroughData).slice(0, 4);
    for (const c of [{}, { region: "california" }, { range: "mtd" }])
      for (const r of big)
        for (const set of rec.DISTRIBUTOR_RECORD_SETS)
          add(`records ${set} ${r.name} ${JSON.stringify(c)}`, () =>
            rec.getDistributorRecords({ level: "distributor", ids: [r.id], keys: r.throughKeys }, P.parseDirectoryScope(c).scope, set),
          );
  },
  // Reorder Radar, reps (My Accounts lists per rep), location detail pages.
  async rr() {
    const L = lib("reorder/load");
    const RM = lib("reorder/model");
    const RL = lib("reps/load");
    const RP = lib("reps/model");
    const P = lib("directory/params");
    const D = lib("directory");
    const today = M.todayIso();
    // Goals inputs: average monthly revenue per location and active customers (HubSpot Type), per territory.
    const RR = lib("run-rate-load");
    const CC = lib("customer-count");
    for (const territory of ["nationwide", "california", "southeast"]) {
      add("goals inputs " + territory, async () => ({
        avg: await RR.avgRevenuePerLocation({ territory, asOf: today }),
        active: await CC.activeCustomerCount({ territory, asOf: today }),
      }));
    }
    add("radar", async () => {
      const r = await L.loadReorderSnapshot(today);
      if (r.state !== "ready") return r;
      const views = [{}, { age: "all" }, { age: "past" }, { region: "california" }, { channel: "kehe" }];
      return { snap: r.data, views: views.map((f) => RM.reorderView(r.data, RM.parseReorderFilters(f))) };
    });
    const periods = [{}, { range: "mtd" }, { range: "all" }, { region: "california" }, { region: "southeast", range: "custom", from: "2026-03-01", to: "2026-06-30" }, { range: "qtd" }];
    for (const c of periods)
      add("reps " + JSON.stringify(c), async () => {
        const { scope } = P.parseDirectoryScope(c);
        const [b, r] = await Promise.all([RL.loadRepSnapshot(scope), L.loadReorderSnapshot(scope.today)]);
        if (b.state !== "ready") return b;
        const od = RP.overdueInRegion(r.data.rows, M.regionStates(scope.region));
        const t = RP.repTable(b.data, od, scope.from);
        return { t, lists: [null, ...t.rows.map((x) => x.owner)].map((o) => RP.repLists(b.data, od, o)) };
      });
    const { scope } = P.parseDirectoryScope({});
    const locations = await D.getLocations({ scope, filters: { ...P.parseDirectoryFilters({}, "locations"), pageSize: 6 } });
    for (const r of locations.data.rows) add("location " + r.name, () => D.getLocation(r.id, scope));
  },
  // Velocity and charts per channel, distributor velocity, New Customers.
  async xt() {
    const V = lib("pods/velocity");
    const C = lib("charts/load");
    const N = lib("new-customers/load");
    const NM = lib("new-customers/model");
    const P = lib("directory/params");
    const DS = lib("directory/distributors");
    for (const c of cross)
      for (const ch of M.channelKeys) {
        const p = M.parseSalesQuery({ ...c, channel: ch });
        const n = ch + " " + JSON.stringify(c);
        const a = { region: p.query.region, channel: ch, period: p.period, today: p.today };
        add("velocity " + n, () => V.loadVelocity(V.velocityScope(a)));
        add("charts " + n, () => C.loadCharts(C.chartScope(a)));
      }
    for (const c of cross) {
      if (c.range === "custom" && c.from === "2026-03-01") continue;
      const { scope } = P.parseDirectoryScope(c);
      add("distvel " + JSON.stringify(c), () => V.loadVelocity(DS.distributorVelocityScope(scope)));
    }
    const today = M.todayIso();
    add("newcust", async () => {
      const r = await N.loadNewCustomerSnapshot(today);
      if (r.state !== "ready") return r;
      const views = [{}, { days: "60" }, { days: "90" }, { days: "90", region: "california" }, { days: "90", channel: "kehe" }];
      return { snap: r.data, views: views.map((f) => NM.ncView(r.data, NM.parseNcFilters(f))) };
    });
  },
  // POD Gaps: every location's gaps, the page's counts and lists under common filters, each rep's tile, chains.
  async gaps() {
    const G = lib("pod-gaps/load");
    const GM = lib("pod-gaps/model");
    const today = M.todayIso();
    const result = await G.loadPodGaps(today);
    if (result.state !== "ready") {
      add("gaps", async () => result);
      return;
    }
    const snap = result.data;
    const rows = snap.locations.map((l) => GM.gapRow(l, snap));
    add("gaps locations", async () =>
      Object.fromEntries(
        rows.map((r) => [
          r.id,
          {
            never: r.never,
            missing: r.missing,
            lost: r.lost,
            flavorsUnknown: r.flavorsUnknown,
            current: r.current,
            active: r.active,
            opportunities: r.opportunities,
          },
        ]),
      ),
    );
    if (snap.fit) add("gaps fit", async () => snap.fit);
    const owners = [...new Set(snap.locations.map((l) => l.owner ?? GM.NO_OWNER))].sort();
    const filters = [
      {},
      { show: "all" },
      ...GM.GAP_TYPES.map((gap) => ({ gap })),
      { region: "california" },
      { region: "southeast" },
      { channel: "kehe" },
      { channel: "direct,dsd" },
      { sort: "name" },
      ...owners.map((owner) => ({ owner })),
    ];
    for (const f of filters)
      add("gaps view " + JSON.stringify(f), async () => {
        const v = GM.gapView(snap, GM.parseGapFilters(f));
        return { counts: v.counts, ids: v.rows.map((r) => r.id), flavors: v.flavors, options: v.options };
      });
    for (const region of regions)
      add("gaps reps " + region, async () => Object.fromEntries([null, ...owners].map((o) => [String(o), GM.repGapCount(snap, o, region)])));
    const byAccount = new Map();
    for (const r of rows) byAccount.set(r.accountId, [...(byAccount.get(r.accountId) ?? []), r]);
    const chains = [...byAccount.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, 12);
    for (const [id, list] of chains) add("gaps account " + list[0].accountName + " " + id, async () => GM.accountGaps(list, snap));
  },
  // Weeks of supply (Stock Status and the KEHE page).
  async supply() {
    const S = lib("supply/load");
    add("supply", () => S.loadWeeksOfSupply(M.todayIso()));
    // KEHE weeks of supply by DC and the method check, from the stock report history.
    const D = lib("supply/dc-supply-load");
    add("supply dc", async () => {
      const result = await D.loadDcSupply(new Date(M.todayIso() + "T18:00:00Z"));
      if (result.state !== "ready") return result;
      // The missing days depend on the clock, not the data; leave them out so two runs compare.
      return { ...result, data: { ...result.data, missingDays: undefined } };
    });
  },
  // Global search.
  async se() {
    const g = lib("search/global-search-load");
    const words = ["sprouts", "kava", "ale", "los angeles", "berry", "co", "natural grocers", "whole", "123", "%", "_a", "st.", "main st", "unfi", "kehe", "alabev", "infd", "florida", "tx", "market", "store", "#1", "the", "a ", "&", "o'", "“", "can", "sticks", "pina colada", "variety", "extract", "flakes", "smoke", "vape", "bar", "kava bar", "inc", "llc", "-", " sprouts ", "SPROUTS", "Sprouts Farmers Market", "é", "zzzzqq", "x", "", "1 ", "north", "south", "san diego", "tampa", "brew", "distribut", "beverage", "shot", "lotus", "retired", "non-product", "4-pack", "raspberry", "é cafe", "\\", "  ", "natural  grocers", "ß", "İ"];
    for (const w of words) add("search " + JSON.stringify(w), () => g.runGlobalSearch(w));
  },
};

(async () => {
  if (!GROUPS[group]) throw new Error(`Unknown group "${group}". Groups: ${Object.keys(GROUPS).join(", ")}`);
  await GROUPS[group]();
  const t0 = RealDate.now();
  const width = Number(process.env.W || 3);
  const timings = {};
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (jobs.length) {
        const [name, fn] = jobs.shift();
        const t = RealDate.now();
        try {
          results[name] = await fn();
        } catch (error) {
          results[name] = { err: String(error && error.message).slice(0, 300) };
        }
        timings[name] = RealDate.now() - t;
      }
    }),
  );
  fs.writeFileSync(out, JSON.stringify(results));
  const errors = Object.entries(results).filter(([, v]) => v && v.err);
  console.log(
    `${group}: ${Object.keys(results).length} items, ${Math.round((RealDate.now() - t0) / 1000)} s, errors ${errors.length}`,
    errors.slice(0, 3).map(([k, v]) => `${k}: ${v.err}`).join("; "),
  );
  process.exit(errors.length ? 2 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
