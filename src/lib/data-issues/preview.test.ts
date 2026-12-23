import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ISSUE_PREVIEW_ROWS, issuePreview, type IssueList, type IssueRow } from "@/lib/data-issues/detect";

const row = (index: number, fields: IssueRow["fields"] = { Owner: "Rep" }, actions?: IssueRow["actions"]): IssueRow => ({
  id: `id-${index}`,
  name: `Store ${index}`,
  hubspotId: String(index),
  hubspotUrl: null,
  detail: "Missing a value",
  fields,
  actions,
});

const list = (rows: IssueRow[]): IssueList => ({
  type: "geocode_failed",
  title: "Could not be placed on the map",
  explanation: "",
  property: "address",
  propertyLabel: "Address",
  owner: "dsd-weekly",
  ownerLabel: "Monthly task",
  count: rows.length,
  rows,
});

describe("Data issues first view", () => {
  it("keeps every count and sends only the first rows of each list", () => {
    const rows = Array.from({ length: 120 }, (_, index) => row(index));
    const full = list(rows);
    const preview = issuePreview({ ok: true, generatedAt: "2026-12-24T00:00:00.000Z", lists: [full], groups: [] });
    assert.equal(preview.lists[0].count, 120);
    assert.equal(preview.lists[0].rows.length, ISSUE_PREVIEW_ROWS);
    assert.deepEqual(preview.lists[0].rows, rows.slice(0, ISSUE_PREVIEW_ROWS));
  });

  it("picks columns and shortcuts from the first 50 rows, as the page did before rows loaded in steps", () => {
    const rows = [
      ...Array.from({ length: 30 }, (_, index) => row(index, { Owner: "Rep", State: "CA" })),
      row(30, { Owner: "Rep", Days: 4 }, [{ label: "Log a call", href: "/x" }]),
      ...Array.from({ length: 19 }, (_, index) => row(31 + index, { Late: "yes" })),
      // Rows after the first 50 do not add columns.
      ...Array.from({ length: 10 }, (_, index) => row(50 + index, { Extra: "x" })),
    ];
    const [shown] = issuePreview({ ok: true, generatedAt: "", lists: [list(rows)], groups: [] }).lists;
    assert.deepEqual(shown.columns, ["Owner", "State", "Days", "Late"]);
    assert.equal(shown.hasActions, true);
  });

  it("keeps each list's build time, so Show more never mixes rows from two builds", () => {
    const a = list([row(1)]);
    const b = { ...list([row(2)]), type: "geocode_approximate" as const };
    const report = { ok: true as const, generatedAt: "2026-12-24T01:00:00.000Z", lists: [a, b], groups: [] };
    const withTimes = issuePreview({ ...report, builtAt: ["2026-12-24T01:00:00.000Z", "2026-12-24T02:00:00.000Z"] });
    assert.deepEqual(withTimes.lists.map((item) => item.builtAt), ["2026-12-24T01:00:00.000Z", "2026-12-24T02:00:00.000Z"]);
    assert.equal(issuePreview(report).lists[1].builtAt, "2026-12-24T01:00:00.000Z");
  });

  it("names each group's lists instead of repeating their rows", () => {
    const full = list([row(1)]);
    const preview = issuePreview({
      ok: true,
      generatedAt: "",
      lists: [full],
      groups: [{ owner: "dsd-weekly", label: "Monthly", note: "", issues: [full], total: 1 }],
    });
    assert.deepEqual(preview.groups, [{ owner: "dsd-weekly", label: "Monthly", note: "", total: 1, types: ["geocode_failed"] }]);
  });
});
