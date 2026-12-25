import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReorderRow } from "@/lib/reorder/model";
import {
  isNewLocation,
  parseListSort,
  needsContact,
  repLists,
  repTable,
  matchRep,
  resolveRep,
  topRows,
  type RepAccount,
  type RepLocation,
  type RepSnapshot,
} from "@/lib/reps/model";

const location = (id: string, owner: string | null, patch: Partial<RepLocation> = {}): RepLocation => ({
  id,
  name: `Store ${id}`,
  state: "CA",
  accountId: `a${id}`,
  accountName: `Account ${id}`,
  hasParent: false,
  owner,
  status: "mature",
  firstOrder: "2026-02-01",
  lastOrder: "2026-12-01",
  revenue: 100,
  prior: 50,
  buys: { channels: ["Direct"], dsdPartners: [] },
  lifetime: 500,
  canPods: 2,
  cansUnreported: false,
  runRate: null,
  runRateTooEarly: false,
  ...patch,
});
const account = (id: string, owner: string | null, lastContact: string | null): RepAccount => ({
  id,
  name: `Account ${id}`,
  owner,
  status: "mature",
  locations: 1,
  lastOrder: "2026-12-01",
  lastContact,
  revenue: 100,
  prior: 50,
  buys: { channels: ["Direct"], dsdPartners: [] },
  canPods: 2,
  cansUnreported: false,
  runRate: null,
  runRateTooEarly: false,
});
const snapshot: RepSnapshot = {
  today: "2026-12-21",
  asOf: "2026-12-21",
  locations: [
    location("1", "Ann", { revenue: 300 }),
    location("2", "Ann", { status: "at-risk", firstOrder: "2025-06-01" }),
    location("3", "Bo", { firstOrder: "2026-11-01" }),
    location("4", null, { revenue: 25.5 }),
  ],
  accounts: [account("1", "Ann", "2026-12-01"), account("2", "Ann", "2026-10-22"), account("3", "Bo", null), account("4", null, null)],
  pods: [
    { owner: "Ann", kind: "can", gained: 5, lost: 2 },
    { owner: null, kind: "can", gained: 1, lost: 0 },
  ],
  activities: [{ owner: "Cy", count: 7 }],
};
const overdue = [{ id: "2", name: "Store 2", owner: "Ann", times: 2 }] as ReorderRow[];

describe("sorting the lists", () => {
  const book: RepSnapshot = {
    ...snapshot,
    locations: [
      location("1", "Ann", { status: "at-risk", revenue: 5, lifetime: 900 }),
      location("2", "Ann", { status: "at-risk", revenue: 50, lifetime: 100 }),
      location("3", "Ann", { status: "at-risk", revenue: 20, lifetime: 400 }),
    ],
  };
  const late = ["1", "2", "3", "9"].map((id, index) => ({ id, name: `Store ${id}`, owner: "Ann", times: index + 2 })) as ReorderRow[];
  const view = (input: Record<string, string>) => {
    const lists = repLists(book, late, "Ann", { overdue: parseListSort(input, "overdue"), risk: parseListSort(input, "risk") });
    return { overdue: lists.overdue.map((row) => row.id).join(""), risk: lists.atRisk.map((row) => row.id).join("") };
  };

  it("starts on how overdue and period revenue, highest first", () => {
    assert.deepEqual(view({}), { overdue: "9321", risk: "231" });
    assert.deepEqual(view({ overdueSort: "nope", riskDir: "up" }), { overdue: "9321", risk: "231" });
  });

  it("sorts each list by lifetime revenue both ways, with unknown revenue last", () => {
    assert.deepEqual(view({ overdueSort: "lifetime", riskSort: "lifetime" }), { overdue: "1329", risk: "132" });
    assert.deepEqual(view({ overdueSort: "lifetime", overdueDir: "asc" }), { overdue: "2319", risk: "231" });
  });
});

describe("top locations and accounts", () => {
  const chain = { accountId: "c", accountName: "Chain", hasParent: true };
  const book: RepSnapshot = {
    ...snapshot,
    locations: [
      location("1", "Ann", { ...chain, revenue: 300, prior: 100, lastOrder: "2026-11-01" }),
      location("2", "Ann", { ...chain, revenue: 200, prior: 0, lastOrder: "2026-12-05" }),
      location("3", "Bo", { ...chain, revenue: 999 }),
      location("4", "Ann", { revenue: 400 }),
      location("5", "Ann", { revenue: 0 }),
    ],
    accounts: [{ ...account("c", "Bo", null), canPods: 6 }],
  };

  it("ranks only this rep's selling locations", () => {
    assert.deepEqual(topRows(book, "Ann").locations.map((row) => row.id), ["4", "1", "2"]);
  });

  it("rolls up only the locations this rep owns, so both lists add up to the rep's revenue", () => {
    const { locations, accounts } = topRows(book, "Ann");
    assert.deepEqual(accounts.map((row) => [row.id, row.revenue, row.prior, row.lastOrder, row.canPods]), [
      ["c", 500, 100, "2026-12-05", 6],
      ["a4", 400, 50, "2026-12-01", 2],
    ]);
    const sum = (rows: { revenue: number }[]) => rows.reduce((total, row) => total + row.revenue, 0);
    assert.equal(sum(accounts), sum(locations));
    assert.equal(sum(accounts), repTable(book, [], null).rows.find((row) => row.owner === "Ann")?.revenue);
    assert.equal(topRows(book, null).accounts[0].revenue, 1499);
  });
});

describe("rep scorecard", () => {
  const { rows, total } = repTable(snapshot, overdue, "2026-01-01");
  const row = (owner: string) => rows.find((item) => item.owner === owner)!;

  it("adds up to the total, with Unassigned for records with no owner", () => {
    assert.equal(rows.at(-1)?.owner, "Unassigned");
    for (const key of ["revenue", "prior", "accounts", "locations", "newLocations", "overdue", "activities", "noContact"] as const) {
      assert.equal(rows.reduce((sum, item) => sum + item[key], 0), total[key], key);
    }
    assert.equal(total.revenue, 525.5);
    assert.equal(rows.reduce((sum, item) => sum + item.pods.can.gained, 0), total.pods.can.gained);
  });

  it("counts each rep's own records", () => {
    assert.deepEqual(
      [row("Ann").revenue, row("Ann").locations, row("Ann").newLocations, row("Ann").overdue, row("Ann").noContact],
      [400, 2, 1, 1, 1],
    );
    assert.equal(row("Cy").activities, 7);
  });

  it("needs contact from the 60th day, or with nothing logged", () => {
    assert.equal(needsContact({ lastContact: "2026-10-22" }, "2026-12-21"), true);
    assert.equal(needsContact({ lastContact: "2026-10-23" }, "2026-12-21"), false);
    assert.equal(needsContact({ lastContact: null }, "2026-12-21"), true);
  });

  it("calls a location new when its first order is inside the period", () => {
    assert.equal(isNewLocation({ firstOrder: "2026-01-01" }, "2026-01-01", "2026-12-21"), true);
    assert.equal(isNewLocation({ firstOrder: "2025-12-31" }, "2026-01-01", "2026-12-21"), false);
    assert.equal(isNewLocation({ firstOrder: "2020-01-01" }, null, "2026-12-21"), true);
    assert.equal(isNewLocation({ firstOrder: null }, null, "2026-12-21"), false);
  });

  it("lists the same records the numbers count", () => {
    const lists = repLists(snapshot, overdue, "Ann");
    assert.deepEqual(lists.atRisk.map((item) => item.id), ["2"]);
    assert.deepEqual(lists.newest.map((item) => item.id), ["1", "2"]);
    assert.equal(lists.noContact.length, row("Ann").noContact);
    assert.equal(lists.overdue.length, row("Ann").overdue);
    assert.equal(repLists(snapshot, overdue, null).newest[0].id, "3");
    assert.deepEqual(repLists(snapshot, overdue, "Unassigned").noContact.map((item) => item.id), ["4"]);
  });
});

describe("whose book opens", () => {
  const known = ["Ann", "Bo"];
  it("opens to the signed-in rep", () => {
    assert.equal(resolveRep({ me: "Ann", admin: false }, "", known), "Ann");
    assert.equal(resolveRep({ me: "Ann", admin: true }, "", known), "Ann");
  });
  it("lets only an admin pick someone else or all reps", () => {
    assert.equal(resolveRep({ me: "Ann", admin: false }, "Bo", known), "Ann");
    assert.equal(resolveRep({ me: "Ann", admin: false }, "all", known), "Ann");
    assert.equal(resolveRep({ me: "Ann", admin: true }, "Bo", known), "Bo");
    assert.equal(resolveRep({ me: "Ann", admin: true }, "all", known), null);
    assert.equal(resolveRep({ me: "Ann", admin: true }, "Nobody", known), "Ann");
  });
  it("starts an admin with no accounts on every rep, and still lets them open their own", () => {
    assert.equal(resolveRep({ me: "Ann", admin: true }, "", known, false), null);
    assert.equal(resolveRep({ me: "Ann", admin: true }, "Ann", known, false), "Ann");
    assert.equal(resolveRep({ me: "Ann", admin: true }, "Bo", known, false), "Bo");
    assert.equal(resolveRep({ me: "Ann", admin: false }, "", known, false), "Ann");
  });
  it("shows every rep to someone with no HubSpot owner, and lets an admin among them pick", () => {
    assert.equal(resolveRep({ me: null, admin: false }, "Bo", known), null);
    assert.equal(resolveRep({ me: null, admin: true }, "", known), null);
    assert.equal(resolveRep({ me: null, admin: true }, "Bo", known), "Bo");
  });
});

describe("matching a sign-in to a HubSpot owner", () => {
  const owners = [
    { id: "1", name: "Ann", email: "ann@example.com" },
    { id: "2", name: "Bo", email: "bo.long@example.com" },
  ];
  const none = { admin: false, ownerId: null };
  it("uses the same email, in any case", () => {
    assert.deepEqual(matchRep("Ann@Example.com", owners, none), { me: "Ann", admin: false, reason: null });
  });
  it("uses the owner id set on the invite list when the emails differ", () => {
    assert.equal(matchRep("bo@example.com", owners, none).reason, "no-owner");
    assert.equal(matchRep("bo@example.com", owners, { admin: false, ownerId: "2" }).me, "Bo");
  });
  it("makes an admin only from the invite list, with or without an owner", () => {
    assert.equal(matchRep("ann@example.com", owners, { admin: true, ownerId: null }).admin, true);
    assert.deepEqual(matchRep("cy@example.com", owners, { admin: true, ownerId: null }), { me: null, admin: true, reason: "no-owner" });
  });
  it("says so when HubSpot's owner list is empty", () => {
    assert.equal(matchRep("ann@example.com", [], none).reason, "owners-unavailable");
  });
});
