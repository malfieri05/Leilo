import { PAGE_SIZES, one, parseDirectoryScope, type SearchInput } from "@/lib/directory/params";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { repCounts } from "@/lib/new-customers/model";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { repGapCount } from "@/lib/pod-gaps/model";
import { NO_OWNER } from "@/lib/reorder/model";
import { currentRep } from "@/lib/reps/access";
import { loadRepSnapshot } from "@/lib/reps/load";
import { REP_LISTS, overdueInRegion, repLists, repTable, resolveRep, type RepListKey } from "@/lib/reps/model";
import { regionStates } from "@/lib/sources/sales-overview-model";

/** Everything My Accounts shows, for the page and its export. Only admins can ask for someone else's book. */
export async function loadMyAccounts(input: SearchInput) {
  const { scope } = parseDirectoryScope(input, new Date());
  const [viewer, book, radar, fresh, gaps] = await Promise.all([
    currentRep(),
    loadRepSnapshot(scope),
    loadReorderSnapshot(scope.today),
    loadNewCustomerSnapshot(scope.today),
    loadPodGaps(scope.today),
  ]);
  if (book.state !== "ready") return book;
  if (radar.state !== "ready") return radar;
  const overdue = overdueInRegion(radar.data.rows, regionStates(scope.region));
  const table = repTable(book.data, overdue, scope.from);
  const names = table.rows.map((row) => row.owner);
  const reps = viewer.me && !names.includes(viewer.me) ? [viewer.me, ...names] : names;
  const ownsAccounts = table.rows.some((row) => row.owner === viewer.me && row.locations > 0);
  const rep = resolveRep(viewer, one(input.rep), reps, ownsAccounts);
  const open = REP_LISTS.find((key) => key === one(input.list)) ?? null;
  const page = Math.floor(Number(one(input.page)));
  const size = Number(one(input.size));
  return {
    state: "ready" as const,
    viewer,
    scope,
    rep,
    // Unassigned sits last in the table and in the list of reps.
    reps: [...reps.filter((name) => name !== NO_OWNER).sort((a, b) => a.localeCompare(b)), ...reps.filter((name) => name === NO_OWNER)],
    // New Customers counts are extra: when they cannot be read, the rest of the page still shows.
    newCustomers: fresh.state === "ready" ? repCounts(fresh.data, rep, scope.region) : null,
    // POD gaps are extra too.
    gapCount: gaps.state === "ready" ? repGapCount(gaps.data, rep, scope.region) : null,
    numbers: rep == null ? table.total : (table.rows.find((row) => row.owner === rep) ?? { ...repTable(EMPTY, [], null).total, owner: rep }),
    table: rep == null ? table : null,
    lists: repLists(book.data, overdue, rep),
    open: open as RepListKey | null,
    page: page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 50,
  };
}

const EMPTY = { today: "", asOf: "", locations: [], accounts: [], pods: [], activities: [] };
