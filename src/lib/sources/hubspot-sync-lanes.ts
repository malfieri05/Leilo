import type { HubSpotStreamPage } from "@/lib/sources/connectors/hubspot";
import {
  applySliceResult,
  beginPass,
  HUBSPOT_LANES,
  hubspotSyncMessage,
  type HubSpotLane,
  type HubSpotSyncState,
} from "@/lib/sources/hubspot-sync-cursor";

/** Vercel stops a sync at 300 seconds. Orders, companies and tickets stop fetching here, which leaves time to save. */
export const RECORDS_BUDGET_MS = 170_000;
/** Contacts use what is left up to here. */
export const CONTACTS_BUDGET_MS = 235_000;
/** Fetch this long at most between saves, so a cut-off sync loses little. */
const CHUNK_MS = 40_000;

export type HubSpotLaneSteps = {
  load: (lane: HubSpotLane) => Promise<HubSpotSyncState>;
  fetch: (state: HubSpotSyncState, deadline: number) => Promise<HubSpotStreamPage>;
  save: (page: HubSpotStreamPage, state: HubSpotSyncState) => Promise<void>;
  saveState: (state: HubSpotSyncState) => Promise<void>;
  /** Rebuild the summary tables. Runs once, after orders and records, and before contacts. */
  derive: () => Promise<void>;
  now?: () => number;
};

/**
 * One sync. Orders, then old Direct orders, then companies and tickets, then contacts. Each lane carries on from its own saved place, and the
 * place is saved only after the rows are. A pass left over from an earlier sync is finished first and then a new one
 * starts, so every sync that reaches the end of orders has the newest ones.
 */
export async function runHubSpotLanes(steps: HubSpotLaneSteps) {
  const now = steps.now ?? Date.now;
  const runStart = now();
  const counts = { orders: 0, companies: 0, tickets: 0, contacts: 0 };
  const states = new Map<HubSpotLane, HubSpotSyncState>();
  let unfinished: HubSpotSyncState | null = null;
  let changed = false;

  async function runLane(lane: HubSpotLane, deadline: number) {
    let state = await steps.load(lane);
    states.set(lane, state);
    for (;;) {
      if (now() >= deadline) return false;
      state = beginPass(state, new Date(now()));
      const page = await steps.fetch(state, Math.min(deadline, now() + CHUNK_MS));
      await steps.save(page, state);
      if (page.accounts.length || page.orders.length) changed = true;
      counts.orders += page.orders.length;
      if (state.stream === "companies") counts.companies += page.accounts.length;
      counts.tickets += page.hubspotTickets.length;
      counts.contacts += page.hubspotContacts.length;
      const carriedOver = Date.parse(state.startedAt!) < runStart;
      const advanced = applySliceResult(state, page, new Date(now()));
      state = advanced.state;
      await steps.saveState(state);
      states.set(lane, state);
      if (!advanced.continueSync && !carriedOver) return true;
    }
  }

  try {
    for (const lane of ["orders", "old_direct", "records"] as const) {
      const done = await runLane(lane, runStart + RECORDS_BUDGET_MS);
      if (!done) unfinished ??= states.get(lane)!;
    }
  } finally {
    // Also after an error, so orders already saved show up.
    if (changed) await steps.derive();
  }
  if (!(await runLane("contacts", runStart + CONTACTS_BUDGET_MS))) unfinished ??= states.get("contacts")!;

  const rows = `Read ${counts.orders} orders, ${counts.companies} companies, ${counts.tickets} tickets and ${counts.contacts} contacts.`;
  return {
    message: `${hubspotSyncMessage(states.get("orders")!, unfinished)} ${rows}`,
    continue: unfinished != null,
    counts,
    states: HUBSPOT_LANES.map((lane) => states.get(lane)!),
  };
}
