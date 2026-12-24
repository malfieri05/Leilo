import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Sql } from "@/lib/db";
import type { TopAccountRow } from "@/lib/sources/channel-trends";
import { formatShare } from "@/lib/format/share";
import {
  leaderTotals,
  mainChannel,
  share,
  withMainChannelShares,
  withShares,
  type LeaderTotals,
} from "@/lib/sources/leader-shares";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

const row = (name: string, revenue: number, key = name): TopAccountRow => ({
  key,
  name,
  href: null,
  city: null,
  state: null,
  revenue,
  canPods: 0,
  mixPods: 0,
  extractPods: 0,
  flakesPods: 0,
  cansUnreported: false,
  industryType: null,
  locationCount: 1,
  postalCode: null,
});

const totals: LeaderTotals = { direct: 1_000, kehe: 500, dsd: 400, unfi: 100, all: 2_000 };

describe("top accounts shares", () => {
  it("divides a channel row by the all-channel total and by its channel's total", () => {
    const [shaped] = withShares([row("A", 250)], "kehe", totals);
    assert.equal(shaped!.shareOfTotal, 250 / 2_000);
    assert.equal(shaped!.shareOfChannel, 250 / 500);
  });

  it("shows no share when a total is $0", () => {
    const [shaped] = withShares([row("A", 0)], "unfi", { ...totals, unfi: 0, all: 0 });
    assert.equal(shaped!.shareOfTotal, null);
    assert.equal(shaped!.shareOfChannel, null);
    assert.equal(share(5, -1), null);
  });

  it("uses the main channel's revenue and total on All Channels", () => {
    const splits = new Map([["A", { direct: 100, kehe: 300, dsd: 0, unfi: 0 }]]);
    const [shaped] = withMainChannelShares([row("A", 400)], splits, totals);
    assert.equal(shaped!.shareOfTotal, 400 / 2_000);
    // Main channel is KEHE: its KEHE revenue over all KEHE revenue, not its whole revenue.
    assert.equal(shaped!.shareOfChannel, 300 / 500);
    assert.equal(shaped!.mainChannel, "KEHE");
  });

  it("picks the channel with the most revenue, ties to the first of Direct, KEHE, DSD, UNFI", () => {
    assert.equal(mainChannel({ direct: 0, kehe: 0, dsd: 5, unfi: 1 }), "dsd");
    assert.equal(mainChannel({ direct: 2, kehe: 2, dsd: 0, unfi: 0 }), "direct");
    assert.equal(mainChannel({ direct: 0, kehe: 0, dsd: 0, unfi: 0 }), null);
  });

  it("leaves the channel share empty when a row has no split", () => {
    const [shaped] = withMainChannelShares([row("A", 10)], new Map(), totals);
    assert.equal(shaped!.shareOfChannel, null);
    assert.equal(shaped!.mainChannel, null);
  });

  it("formats shares as one-decimal percents", () => {
    assert.equal(formatShare(0.1234), "12.3%");
    assert.equal(formatShare(0.0004), "<0.1%");
    assert.equal(formatShare(0), "0.0%");
    assert.equal(formatShare(null), "—");
  });
});

describe("leader totals query", () => {
  const period: ResolvedPeriod = {
    key: "ytd",
    label: "Year to date",
    from: "2026-01-01",
    to: "2026-11-29",
    compareFrom: null,
    compareTo: null,
  };

  it("sums each channel with the predicate its Leaders list uses, and adds the four", async () => {
    const queries: string[] = [];
    const params: unknown[][] = [];
    const sql = {
      query: async (text: string, values: unknown[]) => {
        queries.push(text);
        params.push(values);
        return [{ direct: "10", kehe: "20", dsd: "30", unfi: "40" }];
      },
    } as unknown as Sql;
    const result = await leaderTotals(sql, "org", "nationwide", period, "2026-11-29");
    assert.deepEqual(result, { direct: 10, kehe: 20, dsd: 30, unfi: 40, all: 100 });
    const text = queries[0]!;
    assert.match(text, /= 'Direct'/);
    for (const method of ["KEHE", "DSD", "UNFI"]) assert.match(text, new RegExp(`ordering_method = '${method}'`));
    assert.match(text, /direction = 'through'/);
    assert.equal(params[0]![0], "org");
  });

  it("uses one window for all four channels: 35 months for All time by default, every date on KEHE", async () => {
    const seen: unknown[][] = [];
    const sql = {
      query: async (_text: string, values: unknown[]) => {
        seen.push(values);
        return [{}];
      },
    } as unknown as Sql;
    const allTime = { ...period, from: null, to: null };
    await leaderTotals(sql, "org", "nationwide", allTime, "2026-11-29");
    await leaderTotals(sql, "org", "nationwide", allTime, "2026-11-29", "period");
    const dates = (values: unknown[]) => values.filter((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
    assert.equal(dates(seen[0]!).length, 2);
    assert.equal(dates(seen[1]!).length, 0);
  });
});
