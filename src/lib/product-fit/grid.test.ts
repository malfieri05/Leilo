import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { GapBase, GapItem, GapLocationInput } from "@/lib/pod-gaps/model";
import { productFitGrid, productFitSheet } from "@/lib/product-fit/grid";
import { fitTable, STARTING_FIT_CONFIG, type FitConfig } from "@/lib/product-fit/model";
import { validFitSetting } from "@/lib/product-fit/store";

const asOf = "2026-12-21";
const cans: GapItem[] = [{ kind: "can", item: "Tangerine Mango", last: "2026-12-01" }];

function loc(id: string, industry: string | null, items: GapItem[], extra: Partial<GapLocationInput> = {}): GapLocationInput {
  return {
    id,
    name: id,
    accountId: id,
    accountName: id,
    hasParent: false,
    owner: null,
    industry,
    state: "CA",
    status: "mature",
    channels: ["Direct"],
    partners: [],
    lastOrder: "2026-12-01",
    revenue12m: 100,
    items,
    ...extra,
  };
}

const base: GapBase = {
  asOf,
  flavors: [{ kind: "can", flavor: "Tangerine Mango" }],
  loadedThrough: [],
  locations: [
    // 12 active smoke shops; 4 bought powder (33%), so powder is a fit (Auto) for the other 8.
    ...Array.from({ length: 12 }, (_, n) =>
      loc(`smoke-${n}`, "Smoke/Head Shop", n < 4 ? [...cans, { kind: "powder", item: "", last: "2026-11-01" }] : cans),
    ),
    // A past smoke shop: not active, not listed.
    loc("smoke-past", "Smoke/Head Shop", cans, { status: "past", lastOrder: "2025-01-01" }),
    // 3 liquor stores: powder is Never.
    ...Array.from({ length: 3 }, (_, n) => loc(`liquor-${n}`, "Liquor Store", cans)),
    // No Industry Type: compared with all 15 active stores (4 bought powder, 27%).
    loc("blank", null, cans),
  ],
};
const grid = (config: FitConfig = STARTING_FIT_CONFIG) => productFitGrid({ ...base, fit: fitTable(base.locations, asOf, config) });

describe("Product Fit grid", () => {
  it("counts adoption, active stores, and the locations each cell flags", () => {
    const smoke = grid().rows.find((row) => row.industry === "Smoke/Head Shop")!;
    assert.equal(smoke.active, 12);
    assert.equal(smoke.listed, 12);
    assert.equal(smoke.cells.powder.buyers, 4);
    assert.equal(smoke.cells.powder.fit, true);
    assert.equal(smoke.cells.powder.flagging, 8);
    // Extract and flakes are Auto but no smoke shop bought them: not a fit, and why.
    assert.equal(smoke.cells.extract.flagging, 0);
    assert.equal(smoke.cells.extract.why, "below 15%");
    assert.equal(smoke.withOpportunity, 8);
  });

  it("explains Auto cells with too few active stores, and says nothing for Never", () => {
    const liquor = grid().rows.find((row) => row.industry === "Liquor Store")!;
    assert.equal(liquor.cells.powder.rule, "never");
    assert.equal(liquor.cells.powder.why, null);
    assert.equal(liquor.withOpportunity, 0);
    const changed = grid({ ...STARTING_FIT_CONFIG, rules: { "Liquor Store": { powder: "auto" } } });
    assert.equal(changed.rows.find((row) => row.industry === "Liquor Store")!.cells.powder.why, "fewer than 10 active stores");
  });

  it("compares the blank row with all active stores, and totals the columns", () => {
    const result = grid();
    const blank = result.rows.at(-1)!;
    assert.equal(blank.label, "Needs a type");
    assert.equal(blank.active, 1);
    assert.equal(blank.cells.powder.active, 16);
    assert.equal(blank.cells.powder.buyers, 4);
    assert.equal(blank.cells.powder.flagging, 1);
    assert.equal(result.columns.powder.flagging, 9);
    assert.deepEqual(result.totals, { active: 16, listed: 16, withOpportunity: 9 });
  });

  it("follows a rule change: Always flags every store that never ordered it", () => {
    const always = grid({ ...STARTING_FIT_CONFIG, rules: { "Liquor Store": { powder: "always" } } });
    assert.equal(always.rows.find((row) => row.industry === "Liquor Store")!.cells.powder.flagging, 3);
  });

  it("exports one CSV row per Industry Type and product type", () => {
    const sheet = productFitSheet(grid());
    assert.equal(sheet.rows.length, 3 * 4);
    const row = sheet.rows.find((item) => item.industry === "Smoke/Head Shop" && item.product === "Kava powder")!;
    assert.equal(row.rule, "Auto");
    assert.equal(row.adoption, 4 / 12);
    assert.equal(row.flagging, 8);
    assert.equal(row.why, null);
  });

  it("accepts settings only in range", () => {
    assert.equal(validFitSetting("minAdoption", 0.15), true);
    assert.equal(validFitSetting("minAdoption", 1.5), false);
    assert.equal(validFitSetting("minActive", 10), true);
    assert.equal(validFitSetting("minActive", 2.5), false);
    assert.equal(validFitSetting("minActive", 0), false);
  });
});

describe("who can change Product Fit", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "src", "app", "(dashboard)", "admin", "product-fit", path), "utf8");

  it("checks for an admin before reading anything on the page", () => {
    const page = read("page.tsx");
    const check = page.indexOf("await requireAdmin()");
    assert.ok(check > 0);
    for (const read of ["readFitState(", "readFitLog(", "loadPodGaps("]) assert.ok(page.indexOf(read) > check, read);
    assert.match(page, /if \("error" in actor\) \{\s*return \(\s*<Panel title="Not authorized"/);
  });

  it("checks for an admin in every action before it reads or writes", () => {
    const actions = read("actions.ts");
    const bodies = [...actions.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
    assert.equal(bodies.length, 4);
    for (const [, name, body] of bodies) {
      const at = body.indexOf("return asAdmin(");
      assert.ok(at >= 0, name);
      assert.doesNotMatch(body.slice(0, at), /\bsql\b|\b(setFitRule|setFitSetting|resetFitRules|applyFitRules|readFitState|loadPodGaps)\(/, name);
    }
    assert.match(actions, /async function asAdmin\([\s\S]*?\{\r?\n\s*const actor = await requireAdmin\(\);\r?\n\s*if \("error" in actor\) return/);
  });
});
