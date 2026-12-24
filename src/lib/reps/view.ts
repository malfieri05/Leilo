import { PAGE_SIZES, one, parseDirectoryScope, type SearchInput } from "@/lib/directory/params";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { repCounts, type NcSnapshot } from "@/lib/new-customers/model";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { repGapCount } from "@/lib/pod-gaps/model";
import { NO_OWNER } from "@/lib/reorder/model";
import { currentRep } from "@/lib/reps/access";
import { hiddenTests, splitHidden } from "@/lib/reps/hidden";
import { loadHidden } from "@/lib/reps/hidden-load";
import { loadRepSnapshot } from "@/lib/reps/load";
import { HIDDEN_LIST, REP_LISTS, overdueInRegion, parseListSort, repLists, repTable, resolveRep, topRows } from "@/lib/reps/model";
import { regionStates } from "@/lib/sources/sales-overview-model";

/** Everything My Accounts shows, for the page and its export. Only admins can ask for someone else's book. */
export async function loadMyAccounts(input: SearchInput) {
  const { scope } = parseDirectoryScope(input, new Date());
  const [viewer, book, radar, fresh, gaps, hides] = await Promise.all([
    currentRep(),
    loadRepSnapshot(scope),
    loadReorderSnapshot(scope.today),
    loadNewCustomerSnapshot(scope.today),
    loadPodGaps(scope.today),
    loadHidden(scope.today),
  ]);
  if (book.state !== "ready") return book;
  if (radar.state !== "ready") return radar;
  const overdue = overdueInRegion(radar.data.rows, regionStates(scope.region));
  const table = repTable(book.data, overdue, scope.from);
  const names = table.rows.map((row) => row.owner);
  const reps = viewer.me && !names.includes(viewer.me) ? [viewer.me, ...names] : names;
  const ownsAccounts = table.rows.some((row) => row.owner === viewer.me && row.locations > 0);
  const rep = resolveRep(viewer, one(input.rep), reps, ownsAccounts);
  const open = ([...REP_LISTS, HIDDEN_LIST] as const).find((key) => key === one(input.list)) ?? null;
  // Hides are this person's own, so they are applied here, after the shared results. The table of every rep and the
  // revenue, owned, POD and activity numbers count everything.
  const sorts = { overdue: parseListSort(input, "overdue"), risk: parseListSort(input, "risk") };
  const { shown, hidden } = splitHidden(book.data, overdue, hides ?? []);
  const hiddenLists = repLists(hidden.snapshot, hidden.overdue, rep);
  const hiddenTop = topRows(hidden.snapshot, rep);
  const numbersOf = (from: ReturnType<typeof repTable>) =>
    rep == null ? from.total : (from.rows.find((row) => row.owner === rep) ?? { ...repTable(EMPTY, [], null).total, owner: rep });
  const numbers = numbersOf(table);
  const hiddenNumbers = numbersOf(repTable(hidden.snapshot, hidden.overdue, scope.from));
  const isHidden = hiddenTests(hides ?? []).location;
  // New Customers and POD Gaps counts are extra: when they cannot be read, the rest of the page still shows.
  const fresher = (locations: NcSnapshot["locations"]) =>
    fresh.state === "ready" ? repCounts({ ...fresh.data, locations }, rep, scope.region) : null;
  const newCustomers = fresh.state === "ready" ? fresher(fresh.data.locations) : null;
  const hiddenNew = fresh.state === "ready" && hides?.length ? fresher(fresh.data.locations.filter(isHidden)) : null;
  const gapCount = gaps.state === "ready" ? repGapCount(gaps.data, rep, scope.region) : null;
  const hiddenGaps =
    gaps.state === "ready" && hides?.length
      ? repGapCount({ ...gaps.data, locations: gaps.data.locations.filter(isHidden) }, rep, scope.region)
      : 0;
  const page = Math.floor(Number(one(input.page)));
  const size = Number(one(input.size));
  return {
    state: "ready" as const,
    viewer,
    scope,
    rep,
    // Unassigned sits last in the table and in the list of reps.
    reps: [...reps.filter((name) => name !== NO_OWNER).sort((a, b) => a.localeCompare(b)), ...reps.filter((name) => name === NO_OWNER)],
    newCustomers: newCustomers && {
      days: newCustomers.days,
      newCustomers: newCustomers.newCustomers - (hiddenNew?.newCustomers ?? 0),
      newChannel: newCustomers.newChannel - (hiddenNew?.newChannel ?? 0),
    },
    gapCount: gapCount == null ? null : gapCount - hiddenGaps,
    numbers: {
      ...numbers,
      overdue: numbers.overdue - hiddenNumbers.overdue,
      newLocations: numbers.newLocations - hiddenNumbers.newLocations,
    },
    table: rep == null ? table : null,
    lists: repLists(shown.snapshot, shown.overdue, rep, sorts),
    sorts,
    top: topRows(shown.snapshot, rep),
    topOpen: one(input.top) === "accounts" ? ("accounts" as const) : ("locations" as const),
    /** Everything this person hid, for any rep or region. Null when it could not be read, so nothing is left out. */
    hidden:
      hides?.map((hide) => ({
        ...hide,
        buys: (hide.kind === "account" ? book.data.accounts : book.data.locations).find((row) => row.id === hide.id)?.buys ?? null,
      })) ?? null,
    /** How many hidden records each list and tile leaves out. */
    left: {
      overdue: hiddenLists.overdue.length,
      risk: hiddenLists.atRisk.length,
      new: hiddenLists.newest.length,
      contact: hiddenLists.noContact.length,
      newLocations: hiddenNumbers.newLocations,
      newCustomers: hiddenNew?.newCustomers ?? 0,
      newChannel: hiddenNew?.newChannel ?? 0,
      gaps: hiddenGaps,
      topLocations: hiddenTop.locations.length,
      topAccounts: hiddenTop.accounts.length,
    },
    open,
    page: page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 50,
  };
}

const EMPTY = { today: "", asOf: "", locations: [], accounts: [], pods: [], activities: [] };
