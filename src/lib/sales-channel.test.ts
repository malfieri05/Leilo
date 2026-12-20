import assert from "node:assert/strict";
import test from "node:test";
import { fillStoreHref, salesTabHref } from "@/lib/sales-channel";
import { parseSalesQuery } from "@/lib/sources/sales-overview-model";

test("sales tab href keeps region and range", () => {
  assert.equal(
    salesTabHref("/sales", "region=california&range=mtd", "direct"),
    "/sales/direct?region=california&range=mtd",
  );
});

test("sales tab href keeps a custom period", () => {
  assert.equal(
    salesTabHref("/sales/kehe", "range=custom&from=2026-01-01&to=2026-02-01", "unfi"),
    "/sales/unfi?range=custom&from=2026-01-01&to=2026-02-01",
  );
});

test("sales tab href drops a DSD partner on the other tabs", () => {
  assert.equal(
    salesTabHref("/sales/dsd", "region=california&partner=acme", "kehe"),
    "/sales/kehe?region=california",
  );
});

test("sales tab href keeps a DSD partner on DSD", () => {
  assert.equal(
    salesTabHref("/sales/dsd", "region=california&partner=acme", "dsd"),
    "/sales/dsd?region=california&partner=acme",
  );
});

test("fill store href keeps region and range and names the store", () => {
  const { query } = parseSalesQuery({ region: "california", range: "mtd" });
  const url = new URL(fillStoreHref(query, "abc"), "http://x");
  assert.equal(url.pathname, "/fill-inventory");
  assert.equal(url.searchParams.get("region"), "california");
  assert.equal(url.searchParams.get("range"), "mtd");
  assert.equal(url.searchParams.get("store"), "abc");
  assert.equal(url.hash, "#kehe-fill-store");
  assert.ok(fillStoreHref(parseSalesQuery({}).query, "abc").includes("?store=abc"));
});
