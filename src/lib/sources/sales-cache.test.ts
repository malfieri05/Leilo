import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { packJson, unpackJson } from "@/lib/packed-json";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("shared sales cache", () => {
  const root = "src/app/api/cron";
  const syncs = readdirSync(join(process.cwd(), root)).filter((route) => route !== "warm-sales");

  it("starts and loads a new data version after every scheduled sync, even one that fails", () => {
    assert.ok(syncs.length >= 3);
    for (const route of syncs) {
      const source = read(`${root}/${route}/route.ts`);
      assert.match(source, /finally \{[^}]*await refreshAfterSync\(startedAt\);/, route);
      assert.doesNotMatch(source, /clearSalesReports|updateTag/, route);
    }
  });

  it("is checked every 2 minutes, which covers new deploys", () => {
    const { crons } = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    assert.equal(crons.find((cron) => cron.path === "/api/cron/warm-sales")?.schedule, "*/2 * * * *");
  });

  it("publishes a new data version after the Sync button and file imports, whatever the result", () => {
    const source = read("src/app/(dashboard)/sources/actions.ts");
    assert.equal(source.match(/^ {2}await publishAfterManualSync\(\);/gm)?.length, 2);
  });

  it("never clears the shared results in a way that makes a visitor wait", () => {
    assert.match(read("src/lib/sales-cache.ts"), /revalidateTag\(SALES_REPORTS_TAG, "max"\)/);
    assert.doesNotMatch(read("src/lib/sales-cache.ts"), /expire: 0/);
  });

  it("keys every shared sales result by data version, so a sync never replaces what pages read", () => {
    const files = readdirSync(join(process.cwd(), "src"), { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    const unversioned = new Set(["warmMarker", "generationState", "savedSyncRow", "appliedFitState"]);
    let versioned = 0;
    for (const file of files) {
      const source = read(`src/${file}`);
      const headers = source.split(/^\s*"use cache: remote";/m).slice(0, -1);
      for (const before of headers) {
        const header = [...before.matchAll(/async function (\w+)\(\s*([^)]*)/g)].at(-1);
        assert.ok(header, file);
        if (unversioned.has(header[1])) continue;
        versioned += 1;
        assert.match(header[2], /^generation: number\b/, `${file} ${header[1]}`);
        const wrapper = header[1].replace(/For$/, "");
        assert.match(source, new RegExp(`dataGeneration\\(\\)\\.then\\(\\(generation\\) => ${header[1]}\\(generation`), `${file} ${wrapper}`);
      }
    }
    assert.ok(versioned >= 20, `found ${versioned}`);
  });

  it("lets pages see a published version within 30 seconds, and the refresh read the newest one", () => {
    // A cleared tag only takes effect when the job that cleared it ends, so the version state also expires by time.
    assert.match(read("src/lib/data-generation.ts"), /cacheLife\(\{ stale: 30, revalidate: 30, expire: [^}]+\}\);\s*cacheTag\(DATA_GENERATION_TAG\);/);
    const warm = read("src/lib/sales-warm.ts");
    assert.match(warm, /const state = await readGenerationState\(\);/);
    assert.doesNotMatch(warm, /await generationState\(\)/);
  });

  it("applies Product Fit changes after each sync, and lets pages see applied rules within 30 seconds", () => {
    assert.match(read("src/lib/product-fit/load.ts"), /cacheLife\(\{ stale: 30, revalidate: 30, expire: [^}]+\}\);\s*cacheTag\(PRODUCT_FIT_TAG\);/);
    const warm = read("src/lib/sales-warm.ts");
    assert.match(warm, /await startGeneration\(sql\);\s*\/\/[^\n]*\n\s*await applyFitAfterSync\(sql\);/);
    assert.match(warm, /await publishNewGeneration\(sql\);\s*await applyFitAfterSync\(sql\);/);
    assert.match(warm, /loadPodGaps\(todayIso\(now\), await readAppliedFit\(\)\)/);
  });

  it("lets the next check take over a refresh that was cut off or failed", () => {
    const warm = read("src/lib/sales-warm.ts");
    assert.match(warm, /const mine = await claimWarm\(sql, key\);/);
    assert.match(warm, /if \(mine\) await finishWarm\(sql, key, result\.ok\);/);
    assert.match(warm, /const WARM_LEASE_MS = 6 \* 60_000;/);
  });

  it("tags every shared result, so clearing reaches all of them", () => {
    const files = readdirSync(join(process.cwd(), "src"), { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));
    let shared = 0;
    for (const file of files) {
      const source = read(`src/${file}`);
      for (const part of source.split(/^\s*"use cache: remote";/m).slice(1)) {
        if (/^\s*cacheLife\((?:"minutes"|\{[^}]*\})\);\s*cacheTag\((?:DATA_GENERATION_TAG|SYNC_STATUS_TAG|PRODUCT_FIT_TAG)\);/.test(part)) continue;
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
