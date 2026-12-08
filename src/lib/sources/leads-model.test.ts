import assert from "node:assert/strict";
import test from "node:test";
import {
  accumulateAssortment,
  assortmentFit,
  catalogSlot,
  channelUpsellFit,
  isHighVolume,
  isKavaBarIndustry,
  isUpsellSku,
} from "@/lib/sources/leads-model";

test("upsell catalog keeps cans and drink mixes and drops flakes and extract", () => {
  assert.equal(isUpsellSku("FG-01", "12oz can 12 pack"), true);
  assert.equal(isUpsellSku("MIX-1", "Drink mix stick"), true);
  assert.equal(isUpsellSku("FLAKE-1", "Kava flakes 1lb"), false);
  assert.equal(isUpsellSku("EXT-1", "Kava extract 2oz"), false);
});

test("top 30% includes ranks 1 through 3 of 10 and excludes rank 4", () => {
  assert.equal(isHighVolume(1, 10), true);
  assert.equal(isHighVolume(2, 10), true);
  assert.equal(isHighVolume(3, 10), true);
  assert.equal(isHighVolume(4, 10), false);
});

test("a one-account group is high volume", () => {
  assert.equal(isHighVolume(1, 1), true);
});

test("can pack sizes share one flavor slot and partial coverage is an upsell", () => {
  const twelve = catalogSlot("FG-12-RH", "Raspberry Hibiscus 12oz can");
  const four = catalogSlot("FG-04-RH", "Raspberry Hibiscus 4 pack");
  const lemon = catalogSlot("FG-12-LE", "Lemon Ginger Moscow Mule 12oz can");
  assert.equal(twelve?.slotKey, four?.slotKey);
  assert.ok(lemon && twelve && lemon.slotKey !== twelve.slotKey);
  const fit = assortmentFit(new Set([twelve!.slotKey]), [twelve!, four!, lemon!]);
  assert.equal(fit.carriesAny, true);
  assert.equal(fit.partial, true);
  assert.match(fit.coverage, /Cans 1\/2/);
});

test("kava bar industry detection", () => {
  assert.equal(isKavaBarIndustry("Kava Bars"), true);
  assert.equal(isKavaBarIndustry("Natural Grocer"), false);
});

test("KEHE upsell when missing cans or powders against the fixed lineup", () => {
  const carried = accumulateAssortment([
    { sku: "FG-12-RH", title: "Raspberry Hibiscus 12oz can" },
    { sku: "MIX-LL", title: "Drink Mix Lemon Lime – Single Stick" },
  ]);
  const fit = channelUpsellFit("KEHE", "Natural Grocer", carried);
  assert.equal(fit.qualify, true);
  assert.ok(fit.missing.includes("Tangerine Mango"));
  assert.ok(fit.missing.includes("Berry"));
  assert.ok(fit.missing.includes("Orange"));
});

test("DSD upsell only checks the six can flavors", () => {
  const carried = accumulateAssortment([{ sku: "FG-12-RH", title: "Raspberry Hibiscus 12oz can" }]);
  const fit = channelUpsellFit("DSD", "Natural Grocer", carried);
  assert.equal(fit.qualify, true);
  assert.equal(fit.missing.includes("Berry"), false);
  assert.ok(fit.missing.includes("Lime Margarita"));
});

test("Direct kava bar upsell when cans without extract or flakes", () => {
  const carried = accumulateAssortment([
    { sku: "FG-12-RH", title: "Raspberry Hibiscus 12oz can" },
    { sku: "FG-12-TM", title: "Tangerine Mango 12oz can" },
    { sku: "FG-12-BO", title: "Blackberry Orange 12oz can" },
    { sku: "FG-12-LM", title: "Lime Margarita 12oz can" },
    { sku: "FG-12-MM", title: "Moscow Mule 12oz can" },
    { sku: "FG-12-PC", title: "Pina Colada 12oz can" },
  ]);
  const fit = channelUpsellFit("Direct", "Kava Bars", carried);
  assert.equal(fit.qualify, true);
  assert.ok(fit.missing.includes("Extract or flakes"));
});

test("Direct kava bar upsell when extract without cans", () => {
  const carried = accumulateAssortment([{ sku: "EXT-1", title: "Kava extract 2oz" }]);
  const fit = channelUpsellFit("Direct", "Kava Bars", carried);
  assert.equal(fit.qualify, true);
  assert.ok(fit.missing.includes("Raspberry Hibiscus"));
});
