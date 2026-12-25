import {
  KEHE_PO_BOOKING_LEAD_DAYS,
  KEHE_PO_LEAD_DAYS,
  KEHE_PO_MEASURED_LEAD_MIN,
  KEHE_PO_ROUNDING_UNITS,
  KEHE_PO_SEED_WINDOW_DAYS,
} from "@/config/kehe-po";
import { isPoCancelled, kehePoDc, type KehePo } from "@/lib/supply/kehe-po";
import { receiptKey, type IntervalReceipt } from "@/lib/supply/dc-movement";

const DAY_MS = 86_400_000;
/** Open lines tried together when matching a drop; more than this falls back to oldest-first. */
const MAX_SUBSET_LINES = 12;
/** Pending lines tried as any subset when booking; more than this and only the oldest-first runs are tried. */
const MAX_BOOKING_SUBSET_LINES = 6;

/**
 * Part of one PO's line for a DC × SKU. A line still on order is "active": when KEHE's On PO drops by it, it was
 * delivered. The part HubSpot cancelled (the whole line on a cancelled PO, or what a reduced line lost) is "cancelled":
 * when On PO drops by it, nothing arrived.
 */
export type PoSegment = {
  key: string;
  poId: string;
  poName: string;
  poDate: string;
  /** When Leilo shipped the PO; null while unshipped. An unshipped PO cannot have been delivered. */
  shippedOn: string | null;
  dcCode: string;
  upc: string;
  units: number;
  kind: "active" | "cancelled";
};

export type PoPoint = { stamp: string; date: string; onHand: number | null; onPo: number | null };

export type PoReceipt = { segment: PoSegment; units: number; partial: boolean };

export type PoInterval = {
  from: string;
  to: string;
  fromDate: string;
  toDate: string;
  /** PO lines KEHE booked in the interval. */
  added: PoSegment[];
  delivered: PoReceipt[];
  cancelled: PoReceipt[];
  /** Units of On PO change that no HubSpot PO explains: positive when On PO fell by more, negative when it rose by more. */
  unexplained: number;
  /** False when the On PO change could not be matched to HubSpot POs. */
  explained: boolean;
  /** Previous On PO − current On PO. */
  poDrop: number;
};

export type SnapshotCheck = { date: string; keheOnPo: number; hubspotOpen: number; matches: boolean };

export type SegmentState = { segment: PoSegment; remaining: number; status: "pending" | "open" | "done" | "before"; receivedOn: string | null };

export type DcSkuPoMatch = {
  dcCode: string;
  upc: string;
  /** At the first report: KEHE's On PO, the HubSpot lines taken as on order, and what they leave unexplained. */
  seed: { date: string; keheOnPo: number; matched: number; unexplained: number } | null;
  intervals: PoInterval[];
  snapshots: SnapshotCheck[];
  segments: SegmentState[];
};

export function roundingFor(units: number) {
  return Math.max(KEHE_PO_ROUNDING_UNITS, Math.abs(units) * 0.01);
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Every PO line with a DC and a stock report UPC, split into active and cancelled parts, one per PO × DC × UPC. */
export function poSegments(pos: KehePo[]): PoSegment[] {
  const byKey = new Map<string, PoSegment>();
  for (const po of pos) {
    const dc = kehePoDc(po);
    if (!dc) continue;
    const cancelled = isPoCancelled(po);
    for (const line of po.lines) {
      if (line.mapping !== "upc" || !line.upc) continue;
      const active = cancelled ? 0 : line.units;
      const lost = cancelled ? Math.max(line.firstUnits, line.units) : Math.max(0, line.firstUnits - line.units);
      for (const [kind, units] of [["active", active], ["cancelled", lost]] as const) {
        if (!(units > 0)) continue;
        const key = `${po.objectId}|${dc.code}|${line.upc}|${kind}`;
        const existing = byKey.get(key);
        if (existing) existing.units += units;
        else byKey.set(key, { key, poId: po.objectId, poName: po.name, poDate: po.poDate, shippedOn: po.shippedOn, dcCode: dc.code, upc: line.upc, units, kind });
      }
    }
  }
  return [...byKey.values()].sort(compareSegments);
}

function compareSegments(a: PoSegment, b: PoSegment) {
  return a.poDate.localeCompare(b.poDate) || a.poName.localeCompare(b.poName) || a.kind.localeCompare(b.kind);
}

type Option = { book: SegmentState[]; receive: { state: SegmentState; units: number; partial: boolean }[]; score: number[] };

/**
 * Matches one DC × SKU's KEHE On PO over the stock reports to its HubSpot PO lines.
 *
 * At the first report, the newest lines whose units add up to KEHE's On PO are taken as on order; older ones as already
 * received. Then, for each interval, the lines KEHE would have booked by the report (dated up to a few days after it,
 * since the order is entered after the PO arrives) are added, and a drop in On PO is matched to the open lines that add
 * up to it, oldest first, within rounding. A drop smaller than the oldest open line is a partial receipt. Where several
 * explanations fit, the one that leaves units out (previous on hand + delivered − current on hand) at zero or more
 * wins. A drop on a cancelled part is a cancellation; a change nothing explains is unexplained.
 */
export function matchDcSku(dcCode: string, upc: string, points: PoPoint[], segments: PoSegment[]): DcSkuPoMatch {
  const states: SegmentState[] = segments
    .filter((segment) => segment.dcCode === dcCode && segment.upc === upc)
    .sort(compareSegments)
    .map((segment) => ({ segment, remaining: segment.units, status: "pending", receivedOn: null }));
  const usable = points.filter((point) => point.onPo != null);
  const intervals: PoInterval[] = [];
  const receipts = new Map<SegmentState, { date: string; units: number }[]>();
  const first = usable[0];
  if (!first) return { dcCode, upc, seed: null, intervals, snapshots: [], segments: states };

  const seed = seedOpen(states, first);
  for (let index = 1; index < usable.length; index += 1) {
    const previous = usable[index - 1]!;
    const current = usable[index]!;
    intervals.push(matchInterval(states, previous, current, receipts));
  }
  const snapshots = usable.map((point) => {
    const hubspotOpen = states.reduce((sum, state) => {
      if (state.segment.kind !== "active" || state.status === "before" || state.segment.poDate > point.date) return sum;
      const received = (receipts.get(state) ?? []).filter((receipt) => receipt.date <= point.date);
      return sum + state.segment.units - received.reduce((total, receipt) => total + receipt.units, 0);
    }, 0);
    const keheOnPo = point.onPo ?? 0;
    return { date: point.date, keheOnPo, hubspotOpen, matches: Math.abs(keheOnPo - hubspotOpen) <= roundingFor(keheOnPo) };
  });
  return { dcCode, upc, seed, intervals, snapshots, segments: states };
}

function seedOpen(states: SegmentState[], first: PoPoint) {
  const target = first.onPo ?? 0;
  // POs dated by the report first; ones dated a few days after it only when those cannot add up to On PO.
  // Lines still active in HubSpot before cancelled ones: a cancelled part is on order only if KEHE has not caught up.
  const lag = addDays(first.date, KEHE_PO_BOOKING_LEAD_DAYS);
  const active = states.filter((state) => state.segment.kind === "active");
  const chosen =
    seedChoice(active, first, target, first.date) ??
    seedChoice(states, first, target, first.date) ??
    seedChoice(active, first, target, lag) ??
    seedChoice(states, first, target, lag);
  const matchedExactly = chosen != null;
  const picked = new Set(chosen ?? closestSeed(states, first, target));
  for (const state of states) {
    if (picked.has(state)) state.status = "open";
    // Dated well before the first report and not on order then: received before the reports began. One dated within
    // the booking lag may still be booked later.
    else if (state.segment.poDate < addDays(first.date, -KEHE_PO_BOOKING_LEAD_DAYS)) state.status = "before";
  }
  const matched = sumRemaining([...picked]);
  return { date: first.date, keheOnPo: target, matched, unexplained: matchedExactly ? 0 : target - matched };
}

function seedCandidates(states: SegmentState[], first: PoPoint, latest: string) {
  return states.filter(
    (state) => state.segment.poDate <= latest && state.segment.poDate >= addDays(first.date, -KEHE_PO_SEED_WINDOW_DAYS),
  );
}

/** Newest lines first (a PO still on order is a recent one), whose units add up to On PO; null when none do. */
function seedChoice(states: SegmentState[], first: PoPoint, target: number, latest: string): SegmentState[] | null {
  const candidates = seedCandidates(states, first, latest);
  const newestFirst = [...candidates].reverse();
  let chosen: SegmentState[] | null = null;
  // The newest lines first: a PO still on order at the first report is a recent one.
  for (let take = 0; take <= newestFirst.length && !chosen; take += 1) {
    const subset = newestFirst.slice(0, take);
    if (Math.abs(sumRemaining(subset) - target) <= roundingFor(target)) chosen = subset;
  }
  if (!chosen && candidates.length <= MAX_SUBSET_LINES) {
    let best: { subset: SegmentState[]; oldest: string } | null = null;
    for (const subset of subsets(candidates)) {
      if (Math.abs(sumRemaining(subset) - target) > roundingFor(target)) continue;
      const oldest = subset[0]?.segment.poDate ?? "9999";
      if (!best || oldest > best.oldest || (oldest === best.oldest && subset.length < best.subset.length)) best = { subset, oldest };
    }
    chosen = best?.subset ?? null;
  }
  return chosen;
}

/** When nothing adds up: the newest lines dated by the report that fit under On PO. */
function closestSeed(states: SegmentState[], first: PoPoint, target: number) {
  const chosen: SegmentState[] = [];
  for (const state of [...seedCandidates(states, first, first.date)].reverse()) {
    if (sumRemaining(chosen) + state.remaining <= target + roundingFor(target)) chosen.push(state);
  }
  return chosen;
}

function matchInterval(
  states: SegmentState[],
  previous: PoPoint,
  current: PoPoint,
  receipts: Map<SegmentState, { date: string; units: number }[]>,
): PoInterval {
  const prevPo = previous.onPo ?? 0;
  const curPo = current.onPo ?? 0;
  const bookBy = addDays(current.date, KEHE_PO_BOOKING_LEAD_DAYS);
  const pending = states.filter((state) => state.status === "pending" && state.segment.poDate <= bookBy);
  // KEHE may book any of the pending lines, not only the oldest: a PO cancelled before KEHE booked it never shows up.
  const bookings = pending.length <= MAX_BOOKING_SUBSET_LINES ? subsets(pending) : pending.map((_, index) => pending.slice(0, index)).concat([pending]);
  // How far a booking is from "every active line dated by the report": lines missed, lines booked early or cancelled.
  const bookingCost = (book: SegmentState[]) => {
    const inBook = new Set(book);
    const missed = pending.filter((state) => !inBook.has(state) && state.segment.kind === "active" && state.segment.poDate <= current.date).length;
    const odd = book.filter((state) => state.segment.kind === "cancelled" || state.segment.poDate > current.date).length;
    return [missed, odd, book.reduce((sum, state) => sum + pending.indexOf(state), 0)];
  };
  // Lines KEHE has on order that can leave it now: a cancelled part any time, an active one once Leilo has shipped it.
  const open = states.filter(
    (state) =>
      state.status === "open" &&
      (state.segment.kind === "cancelled" || (state.segment.shippedOn != null && state.segment.shippedOn <= current.date)),
  );
  const known = previous.onHand != null && current.onHand != null;
  const outOk = (delivered: number) => !known || previous.onHand! + delivered - current.onHand! >= -KEHE_PO_ROUNDING_UNITS;
  // A delivery shows as a rise in on hand: one without a rise is a worse explanation.
  const rose = !known || current.onHand! > previous.onHand!;

  let best: Option | null = null;
  const consider = (book: SegmentState[], receive: Option["receive"], partial: boolean) => {
    const delivered = receive.reduce((sum, item) => sum + (item.state.segment.kind === "active" ? item.units : 0), 0);
    const indexSum = receive.reduce((sum, item) => sum + open.indexOf(item.state), 0);
    const [missed, odd, bookIndex] = bookingCost(book);
    const score = [outOk(delivered) ? 0 : 1, delivered > 0 && !rose ? 1 : 0, partial ? 1 : 0, missed!, odd!, bookIndex!, indexSum, receive.length];
    if (!best || compareScores(score, best.score) < 0) best = { book, receive, score };
  };
  for (const book of bookings) {
    const added = sumRemaining(book);
    const drop = prevPo + added - curPo;
    if (Math.abs(drop) <= roundingFor(drop)) {
      consider(book, [], false);
      continue;
    }
    if (drop < 0) continue;
    let exact = false;
    const pool = open.length <= MAX_SUBSET_LINES ? subsets(open) : [open];
    for (const subset of pool) {
      if (!subset.length || Math.abs(sumRemaining(subset) - drop) > roundingFor(drop)) continue;
      exact = true;
      consider(book, subset.map((state) => ({ state, units: state.remaining, partial: false })), false);
    }
    if (exact) continue;
    // Oldest open lines in full, then part of the next one: a partial receipt (never of a cancelled part).
    const receive: Option["receive"] = [];
    let left = drop;
    for (const state of open) {
      if (left <= roundingFor(left)) break;
      if (state.remaining <= left + roundingFor(left)) {
        receive.push({ state, units: state.remaining, partial: false });
        left -= state.remaining;
      } else if (state.segment.kind === "active") {
        receive.push({ state, units: left, partial: true });
        left = 0;
      } else break;
    }
    // The weakest explanation, so only where on hand rose.
    if (rose && receive.length && left <= roundingFor(drop)) consider(book, receive, true);
  }

  const base = { from: previous.stamp, to: current.stamp, fromDate: previous.date, toDate: current.date, poDrop: prevPo - curPo };
  const chosen = best as Option | null;
  if (!chosen) {
    // Nothing fits: book the lines that leave the smallest unexplained change (closest to the dated ones on a tie).
    let added: SegmentState[] = [];
    let bestScore: number[] | null = null;
    for (const book of bookings) {
      const score = [Math.abs(prevPo + sumRemaining(book) - curPo), ...bookingCost(book)];
      if (!bestScore || compareScores(score, bestScore) < 0) {
        bestScore = score;
        added = book;
      }
    }
    for (const state of added) state.status = "open";
    return {
      ...base,
      added: added.map((state) => state.segment),
      delivered: [],
      cancelled: [],
      unexplained: prevPo + sumRemaining(added) - curPo,
      explained: false,
    };
  }
  const added = chosen.book;
  for (const state of added) state.status = "open";
  const delivered: PoReceipt[] = [];
  const cancelled: PoReceipt[] = [];
  for (const item of chosen.receive) {
    item.state.remaining -= item.units;
    if (item.state.remaining <= roundingFor(item.state.segment.units)) {
      item.state.remaining = 0;
      item.state.status = "done";
      item.state.receivedOn = current.date;
    }
    receipts.set(item.state, [...(receipts.get(item.state) ?? []), { date: current.date, units: item.units }]);
    const receipt = { segment: item.state.segment, units: item.units, partial: item.partial };
    (item.state.segment.kind === "active" ? delivered : cancelled).push(receipt);
  }
  return { ...base, added: added.map((state) => state.segment), delivered, cancelled, unexplained: 0, explained: true };
}

function compareScores(a: number[], b: number[]) {
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return a[index]! - b[index]!;
  return 0;
}

function sumRemaining(states: SegmentState[]) {
  return states.reduce((sum, state) => sum + state.remaining, 0);
}

/** Every subset, in order: the empty set first. */
function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let mask = 0; mask < 1 << items.length; mask += 1) out.push(items.filter((_, index) => mask & (1 << index)));
  return out;
}

type HistoryPoint = {
  rowKind: "sku" | "subtotal";
  dcCode: string;
  upc: string;
  keheTimestamp: string;
  reportDate: string;
  qtyOnHand: number | null;
  qtyOnPo: number | null;
};

/** Every DC × SKU series in the stock history matched to the POs, keyed "DC|UPC". */
export function matchAll(history: HistoryPoint[], pos: KehePo[]): Map<string, DcSkuPoMatch> {
  const segments = poSegments(pos);
  const series = new Map<string, HistoryPoint[]>();
  for (const row of history) {
    if (row.rowKind !== "sku") continue;
    const key = `${row.dcCode}|${row.upc}`;
    series.set(key, [...(series.get(key) ?? []), row]);
  }
  const matches = new Map<string, DcSkuPoMatch>();
  for (const [key, rows] of series) {
    const sorted = [...rows].sort((a, b) => a.keheTimestamp.localeCompare(b.keheTimestamp));
    const points = sorted.map((row) => ({ stamp: row.keheTimestamp, date: row.reportDate, onHand: row.qtyOnHand, onPo: row.qtyOnPo }));
    matches.set(key, matchDcSku(sorted[0]!.dcCode, sorted[0]!.upc, points, segments));
  }
  return matches;
}

/** Per interval of a match: whether the POs explained the On PO change, and the units delivered. */
export function receiptsOf(match: DcSkuPoMatch | undefined): Map<string, IntervalReceipt> | undefined {
  if (!match) return undefined;
  return new Map(
    match.intervals.map((interval) => [
      receiptKey(interval.from, interval.to),
      { explained: interval.explained, delivered: interval.delivered.reduce((sum, receipt) => sum + receipt.units, 0) },
    ]),
  );
}

/** A delivery: the PO, the DC, and how many days after the PO date the stock report showed it. */
export type PoDelivery = { poId: string; poName: string; dcCode: string; upc: string; poDate: string; receivedOn: string; units: number; leadDays: number; partial: boolean };

export function deliveriesOf(matches: DcSkuPoMatch[]): PoDelivery[] {
  return matches.flatMap((match) =>
    match.intervals.flatMap((interval) =>
      interval.delivered.map((receipt) => ({
        poId: receipt.segment.poId,
        poName: receipt.segment.poName,
        dcCode: match.dcCode,
        upc: match.upc,
        poDate: receipt.segment.poDate,
        receivedOn: interval.toDate,
        units: receipt.units,
        leadDays: daysBetween(receipt.segment.poDate, interval.toDate),
        partial: receipt.partial,
      })),
    ),
  );
}

export type DcLeadTime = { dcCode: string; deliveries: number; typicalDays: number | null; minDays: number | null; maxDays: number | null };

/** PO-to-receipt days per DC, one per PO and report (a PO's SKUs usually arrive together). */
export function leadTimes(deliveries: PoDelivery[]): DcLeadTime[] {
  const byDc = new Map<string, Map<string, number>>();
  for (const delivery of deliveries) {
    const list = byDc.get(delivery.dcCode) ?? new Map<string, number>();
    list.set(`${delivery.poId}|${delivery.receivedOn}`, delivery.leadDays);
    byDc.set(delivery.dcCode, list);
  }
  return [...byDc.entries()]
    .map(([dcCode, list]) => {
      const days = [...list.values()].sort((a, b) => a - b);
      return { dcCode, deliveries: days.length, typicalDays: median(days), minDays: days[0] ?? null, maxDays: days.at(-1) ?? null };
    })
    .sort((a, b) => a.dcCode.localeCompare(b.dcCode));
}

function median(values: number[]) {
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle]! : Math.round((values[middle - 1]! + values[middle]!) / 2);
}

/** When a PO should reach its DC: the DC's measured lead times once it has enough, else 3 to 6 weeks. */
export function expectedArrival(poDate: string, lead: DcLeadTime | undefined) {
  const measured = lead && lead.deliveries >= KEHE_PO_MEASURED_LEAD_MIN && lead.minDays != null && lead.maxDays != null;
  const from = measured ? lead.minDays! : KEHE_PO_LEAD_DAYS.min;
  const to = measured ? lead.maxDays! : KEHE_PO_LEAD_DAYS.max;
  return { from: addDays(poDate, from), to: addDays(poDate, to), measured: Boolean(measured) };
}
