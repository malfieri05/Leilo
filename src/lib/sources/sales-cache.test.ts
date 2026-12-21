import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { packJson, unpackJson } from "@/lib/packed-json";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("shared sales cache", () => {
  const root = "src/app/api/cron";
  const syncs = readdirSync(join(process.cwd(), root)).filter((route) => route !== "warm-sales");

  it("is cleared, then loaded again, by every scheduled sync, even one that fails", () => {
    assert.ok(syncs.length >= 3);
    for (const route of syncs) {
      assert.match(
        read(`${root}/${route}/route.ts`),
        /finally \{[^}]*clearSalesReports\(\);\s*warmAfterSync\(startedAt\);/,
        route,
      );
    }
  });

  it("is checked every 2 minutes, which covers new deploys", () => {
    const { crons } = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    assert.equal(crons.find((cron) => cron.path === "/api/cron/warm-sales")?.schedule, "*/2 * * * *");
  });

  it("is cleared by the Sync button and file imports, whatever the result", () => {
    const source = read("src/app/(dashboard)/sources/actions.ts");
    assert.equal(source.match(/^ {2}updateTag\(SALES_REPORTS_TAG\);/gm)?.length, 2);
  });

  it("tags every shared result, so clearing reaches all of them", () => {
    const files = readdirSync(join(process.cwd(), "src"), { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    let shared = 0;
    for (const file of files) {
      const source = read(`src/${file}`);
      for (const part of source.split(/^\s*"use cache: remote";/m).slice(1)) {
        shared += 1;
        assert.match(part, /^\s*cacheLife\("(?:hours|days)"\);\s*cacheTag\(SALES_REPORTS_TAG(?:, WARM_TAG)?\);/, file);
      }
    }
    assert.ok(shared >= 15, `found ${shared}`);
  });

  it("packs a list and gives the same list back", () => {
    const rows = [{ id: "1", name: "Café “Kava”", revenue: 12.34, city: null }, { id: "2", name: "", revenue: 0, city: "LA" }];
    assert.deepEqual(unpackJson(packJson(rows)), rows);
  });
});
