import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  boughtText,
  classifyLocation,
  locationBadges,
  ncView,
  parseNcFilters,
  trendWeeks,
  weekStart,
  type NcLocation,
  type Visit,
} from "./model";

const TODAY = "2026-12-21";
const CANS = { can: 2, powder: 0, extract: 0, flakes: 0, unreported: 0 };

function visit(date: string, channel: Visit["channel"], amount: number, extra: Partial<Visit> = {}): Visit {
  return { date, channel, amount, partner: null, bought: CANS, ...extra };
}

function location(id: string, visits: Visit[], extra: Partial<NcLocation> = {}): NcLocation {
  return {
    id,
    name: `Store ${id}`,
    city: "Austin",
    state: "TX",
    accountId: id,
    accountName: `Store ${id}`,
    hasParent: false,
    owner: "Zak Burke",
    industry: "Kava Bars",
    visits,
    ...extra,
  };
}

describe("new customer rule", () => {
  it("counts a location whose first paid order is in the window", () => {
    const found = classifyLocation(location("a", [visit("2026-12-10", "Direct", 150)]), TODAY, 30);
    assert.equal(found?.kind, "new");
    assert.equal(found?.kind === "new" && found.row.daysAgo, 11);
  });

  it("keeps it on the list for the whole window after it reorders", () => {
    const loc = location("b", [visit("2026-09-25", "Direct", 100), visit("2026-11-21", "Direct", 80)]);
    const found = classifyLocation(loc, TODAY, 90);
    assert.equal(found?.kind, "new");
    if (found?.kind !== "new") return;
    assert.equal(found.row.daysAgo, 87);
    assert.equal(found.row.secondDate, "2026-11-21");
    assert.equal(found.row.ordersSince, 1);
    assert.equal(found.row.revenueSince, 80);
    assert.equal(found.row.lastDate, "2026-11-21");
    // Out of the 30- and 60-day windows, since the first order is 87 days ago.
    assert.equal(classifyLocation(loc, TODAY, 60), null);
  });

  it("counts today and leaves out the day the window ends", () => {
    assert.equal(classifyLocation(location("c", [visit(TODAY, "Direct", 10)]), TODAY, 30)?.kind, "new");
    assert.equal(classifyLocation(location("d", [visit("2026-11-21", "Direct", 10)]), TODAY, 30), null);
    assert.equal(classifyLocation(location("e", [visit("2026-11-22", "Direct", 10)]), TODAY, 30)?.kind, "new");
  });

  it("never counts a $0 order as the first order", () => {
    const loc = location("f", [visit("2026-08-01", "Direct", 0), visit("2026-12-01", "Direct", 90)]);
    const found = classifyLocation(loc, TODAY, 30);
    assert.equal(found?.kind === "new" && found.row.firstDate, "2026-12-01");
  });

  it("adds up a first day with two channels and names the larger one", () => {
    const loc = location("g", [
      visit("2026-12-05", "DSD", 40, { partner: "alabev", bought: { can: 1, powder: 0, extract: 0, flakes: 0, unreported: 0 } }),
      visit("2026-12-05", "KEHE", 120, { bought: { can: 3, powder: 1, extract: 0, flakes: 0, unreported: 0 } }),
    ]);
    const found = classifyLocation(loc, TODAY, 30);
    assert.equal(found?.kind, "new");
    if (found?.kind !== "new") return;
    assert.equal(found.row.channel, "KEHE");
    assert.equal(found.row.partner, null);
    assert.equal(found.row.firstAmount, 160);
    assert.deepEqual(found.row.bought, { can: 3, powder: 1, extract: 0, flakes: 0, unreported: 0 });
    assert.equal(found.row.secondDate, null);
  });
});

describe("new to a channel rule", () => {
  const kehe = location("k", [
    visit("2025-06-01", "KEHE", 300),
    visit("2026-10-01", "KEHE", 280),
    visit("2026-12-02", "Direct", 95),
    visit("2026-12-15", "Direct", 60),
  ]);

  it("flags an existing KEHE store's first Direct order", () => {
    const found = classifyLocation(kehe, TODAY, 30);
    assert.equal(found?.kind, "channel");
    if (found?.kind !== "channel") return;
    assert.deepEqual(found.row.existing, [{ channel: "KEHE", firstDate: "2025-06-01" }]);
    assert.equal(found.row.channel, "Direct");
    assert.equal(found.row.firstAmount, 95);
    assert.equal(found.row.secondDate, "2026-12-15");
  });

  it("is never also a new customer", () => {
    for (const days of [30, 60, 90]) assert.notEqual(classifyLocation(kehe, TODAY, days)?.kind, "new");
  });

  it("leaves out a new customer that adds a second channel inside the window", () => {
    const loc = location("n", [visit("2026-12-01", "DSD", 50, { partner: "alabev" }), visit("2026-12-10", "Direct", 70)]);
    assert.equal(classifyLocation(loc, TODAY, 30)?.kind, "new");
  });

  it("does not count a channel that started before the window", () => {
    const loc = location("o", [visit("2025-01-01", "KEHE", 10), visit("2026-08-01", "Direct", 10)]);
    assert.equal(classifyLocation(loc, TODAY, 90), null);
    assert.equal(classifyLocation(loc, TODAY, 180)?.kind, "channel");
  });

  it("keeps the DSD partner of the new channel", () => {
    const loc = location("p", [visit("2025-01-01", "Direct", 10), visit("2026-12-03", "DSD", 44, { partner: "infd" })]);
    const found = classifyLocation(loc, TODAY, 30);
    assert.equal(found?.kind === "channel" && found.row.partner, "infd");
  });
});

describe("badges", () => {
  it("shows New customer for 90 days after the first order", () => {
    assert.deepEqual(locationBadges(location("a", [visit("2026-09-23", "Direct", 5)]), TODAY), [{ kind: "new", since: "2026-09-23" }]);
    assert.deepEqual(locationBadges(location("a", [visit("2026-09-22", "Direct", 5)]), TODAY), []);
  });

  it("shows New to a channel for 90 days after its first order there", () => {
    const loc = location("k", [visit("2025-06-01", "KEHE", 300), visit("2026-12-02", "Direct", 95)]);
    assert.deepEqual(locationBadges(loc, TODAY), [{ kind: "channel", channel: "Direct", since: "2026-12-02" }]);
  });
});

describe("page view", () => {
  const rows = [
    location("1", [visit("2026-12-20", "Direct", 100)]),
    location("2", [visit("2026-12-01", "KEHE", 200), visit("2026-12-10", "KEHE", 50)], { owner: null, state: "CA" }),
    location("3", [visit("2026-11-01", "DSD", 300, { partner: "alabev" })]),
    location("4", [visit("2026-11-10", "Direct", 30)]),
    location("5", [visit("2025-01-01", "KEHE", 10), visit("2026-12-12", "Direct", 70)]),
  ];
  const snapshot = { today: TODAY, locations: rows };

  it("switching 30 / 60 / 90 changes the counts as expected", () => {
    const at = (days: string) => ncView(snapshot, parseNcFilters({ days })).summary.count;
    assert.equal(at("30"), 2);
    assert.equal(at("60"), 4);
    assert.equal(at("90"), 4);
    // The window just before 30 days holds the two November first orders.
    assert.equal(ncView(snapshot, parseNcFilters({})).summary.prior, 2);
  });

  it("puts no location in both sections", () => {
    for (const days of ["30", "60", "90"]) {
      const view = ncView(snapshot, parseNcFilters({ days }));
      const one = new Set(view.newCustomers.map((row) => row.id));
      assert.ok(view.newChannel.every((row) => !one.has(row.id)));
    }
  });

  it("adds up the tiles and the channel moves", () => {
    const view = ncView(snapshot, parseNcFilters({}));
    assert.equal(view.summary.firstRevenue, 300);
    assert.equal(view.summary.averageFirst, 150);
    assert.equal(view.summary.reordered, 1);
    assert.equal(view.summary.reorderedShare, 0.5);
    assert.deepEqual(
      view.summary.byChannel.map((entry) => [entry.channel, entry.count]),
      [["Direct", 1], ["KEHE", 1], ["DSD", 0], ["UNFI", 0]],
    );
    assert.deepEqual(view.channelSummary.moves, [{ from: "KEHE", to: "Direct", count: 1, revenue: 70 }]);
  });

  it("filters by channel, owner, region and partner, and keeps them in the URL shape", () => {
    assert.equal(ncView(snapshot, parseNcFilters({ days: "60", channel: "direct" })).summary.count, 2);
    assert.equal(ncView(snapshot, parseNcFilters({ days: "60", owner: "Unassigned" })).summary.count, 1);
    assert.equal(ncView(snapshot, parseNcFilters({ days: "60", region: "california" })).summary.count, 1);
    assert.equal(ncView(snapshot, parseNcFilters({ days: "60", partner: "alabev" })).summary.count, 1);
    assert.equal(parseNcFilters({ days: "45" }).days, 30);
  });

  it("lists the newest first", () => {
    const view = ncView(snapshot, parseNcFilters({ days: "60" }));
    assert.deepEqual(view.newCustomers.map((row) => row.id), ["1", "2", "4", "3"]);
  });

  it("counts the trend by week of the first order", () => {
    const weeks = trendWeeks(snapshot, parseNcFilters({}));
    assert.equal(weeks.length, 13);
    assert.equal(weeks[12].start, "2026-12-21");
    assert.equal(weeks[12].end, TODAY);
    assert.equal(weeks[11].counts.Direct, 1);
    assert.equal(weeks.reduce((sum, week) => sum + week.total, 0), 4);
    assert.equal(weekStart("2026-12-27"), "2026-12-21");
  });

  it("describes what a first order held", () => {
    assert.equal(boughtText({ can: 3, powder: 1, extract: 1, flakes: 0, unreported: 0 }), "Can (3 flavors), Kava powder (1 flavor), Kava extract");
    assert.equal(boughtText({ can: 0, powder: 0, extract: 0, flakes: 0, unreported: 1 }), "Can (flavors not reported)");
    assert.equal(boughtText(null), "Not known");
  });
});
