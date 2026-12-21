import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Sql } from "@/lib/db";
import { topAccountLeaders, topAccounts, trendRange } from "@/lib/sources/channel-trends";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

const period = (overrides: Partial<ResolvedPeriod>): ResolvedPeriod => ({
  key: "ytd",
  label: "Year to date",
  from: "2026-01-01",
  to: "2026-11-29",
  compareFrom: null,
  compareTo: null,
  ...overrides,
});

describe("channel trend range", () => {
  it("uses the selected period when dates are set", () => {
    assert.deepEqual(trendRange(period({}), "2026-11-29"), {
      from: "2026-01-01",
      to: "2026-11-29",
      grain: "month",
    });
  });

  it("caps all time at 36 monthly buckets", () => {
    const range = trendRange(period({ key: "all", from: null, to: null, label: "All time" }), "2026-11-29");
    assert.equal(range.to, "2026-11-29");
    assert.equal(range.grain, "month");
    assert.equal(range.from, "2023-12-29");
  });
});

/** Captures the SQL a loader sends, answering with no rows. */
function capture() {
  const queries: string[] = [];
  const sql = { query: async (text: string) => (queries.push(text), []) } as unknown as Sql;
  return { sql, queries };
}

/** The outermost query's GROUP BY list (the last GROUP BY in the text, up to HAVING / ORDER BY / LIMIT). */
function mainGroupBy(text: string) {
  const at = text.lastIndexOf("GROUP BY");
  return text.slice(at + "GROUP BY".length).split(/\b(?:HAVING|ORDER BY|LIMIT)\b/)[0]!.trim();
}

describe("leader queries", () => {
  const scope = { params: ["org"], whereSql: "TRUE" };

  // Phase 7 put a new first column on the top-accounts query; "GROUP BY ..., 5" then grouped the postal code instead
  // of the industry type, and Postgres refused the query (the DSD page's "Server Components render" error).
  it("group by expressions, never by column position", async () => {
    for (const load of [topAccounts, topAccountLeaders]) {
      const { sql, queries } = capture();
      await load(sql, scope, period({}), "2026-11-29");
      const items = mainGroupBy(queries[0]!).split(",").map((item) => item.trim());
      assert.ok(items.length > 0);
      assert.deepEqual(items.filter((item) => /^\d+$/.test(item)), [], `${load.name} groups by a column number`);
    }
  });

  it("groups top accounts by the industry type it selects", async () => {
    const { sql, queries } = capture();
    await topAccounts(sql, scope, period({}), "2026-11-29");
    const text = queries[0]!;
    const industry = text.match(/\n\s*(NULLIF\(btrim\([^\n]*\), ''\)) AS industry_type,/)?.[1];
    assert.ok(industry, "industry_type column not found");
    assert.ok(mainGroupBy(text).includes(industry), "industry_type is not in the GROUP BY");
  });
});
