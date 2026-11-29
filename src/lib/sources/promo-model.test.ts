import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { syncMessageForFeed } from "@/lib/sources/google-sheet-feeds";
import { valuesToCsv } from "@/lib/sources/google-sheets/sheet-values";
import { buildPromoYearSheet, splitPromoAndFees } from "@/lib/sources/promo-model";
import { parsePromoCalendar } from "@/lib/sources/promo/parse-calendar";
import { splitCsv } from "@/lib/sources/fields";

test("the KEHE calendar unpivots month cells and keeps UNFI", () => {
  const parsed = parsePromoCalendar(readFileSync("fixtures/promo-calendar-kehe-2025-2027.csv", "utf8"));
  const events = parsed.promoEvents ?? [];
  assert.ok(events.length >= 40);
  assert.equal(new Set(events.map((event) => event.eventKey)).size, events.length);
  const kehe = events.filter((event) => event.account === "KeHE");
  assert.ok(kehe.some((event) => event.monthLabel === "Apr 2025"));
  const cancelled = kehe.find((event) => event.monthLabel === "Jun 2026");
  assert.equal(cancelled?.status, "cancelled");
  const sprouts = events.find((event) => event.account.startsWith("Sprouts") && event.monthLabel === "Jan 2026");
  assert.equal(sprouts?.startDate, "2025-12-31");
  assert.equal(sprouts?.endDate, "2026-01-27");
  const unfi = events.find((event) => event.account === "UNFI");
  assert.equal(unfi?.channel, "UNFI");
  assert.equal(parsed.promoSnapshot?.rows.some((row) => row.account === "Legend"), false);
});

test("sync messages split per Google Sheet feed", () => {
  const message =
    'Promotion calendar: synced tab "KEHE" (108 promotion cells). SKU and price list: 42 rows stored as reference data.';
  assert.equal(
    syncMessageForFeed(message, "Promotion calendar"),
    'Promotion calendar: synced tab "KEHE" (108 promotion cells).',
  );
  assert.equal(syncMessageForFeed(message, "SKU and price list"), "SKU and price list: 42 rows stored as reference data.");
});

test("the year sheet splits fees and keeps a start date on its month", () => {
  assert.deepEqual(splitPromoAndFees("15% OI + $75 TPR fee"), { promo: "15% OI", fees: "$75 TPR fee" });
  const sheet = buildPromoYearSheet({
    year: 2026,
    channel: "all",
    months: ["Jan 2026"],
    rows: [
      {
        account: "Sprouts",
        accountType: "Retailer",
        distributor: "KeHE",
        channel: "KEHE",
        notes: "Buyer pending",
        cells: ["TPR 2 for $7 (1/28-2/24/26)"],
      },
    ],
    events: [
      {
        eventKey: "sprouts-jan",
        account: "Sprouts",
        distributor: "KeHE",
        channel: "KEHE",
        year: 2026,
        month: 1,
        summary: "TPR 2 for $7 (1/28-2/24/26)",
        status: "active",
        startDate: "2026-01-28",
        endDate: "2026-02-24",
      },
    ],
  });
  assert.equal(sheet.length, 1);
  assert.equal(sheet[0].months[0].start.text, "1/28/2026");
  assert.equal(sheet[0].months[1].end.text, "2/24/2026");
  assert.equal(sheet[0].months[0].scan.text, "TPR 2 for $7 (1/28-2/24/26)");
  assert.equal(sheet[0].notes, "Buyer pending");
});

test("Google sheet grids round-trip through valuesToCsv", () => {
  const fixture = readFileSync("fixtures/promo-calendar-kehe-2025-2027.csv", "utf8");
  const fromFile = parsePromoCalendar(fixture);
  const fromGrid = parsePromoCalendar(valuesToCsv(splitCsv(fixture)));
  assert.equal(fromGrid.promoEvents?.length, fromFile.promoEvents?.length);
});
