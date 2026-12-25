import { poStageLabel, type KehePo } from "@/lib/supply/kehe-po";
import {
  deliveriesOf,
  expectedArrival,
  leadTimes,
  roundingFor,
  type DcLeadTime,
  type DcSkuPoMatch,
  type PoDelivery,
  type PoSegment,
} from "@/lib/supply/kehe-po-match";

export type PoEventKind = "delivered" | "cancelled" | "unexplained-drop" | "unexplained-rise";

/** One interval where KEHE's On PO changed in a way that takes a PO off order, or that no HubSpot PO explains. */
export type PoEvent = {
  dcCode: string;
  dcLabel: string;
  upc: string;
  sku: string;
  fromDate: string;
  toDate: string;
  kind: PoEventKind;
  /** Previous On PO − current On PO. */
  poDrop: number;
  /** Units delivered or cancelled, or the unexplained units. */
  units: number;
  poNames: string[];
};

export type PoDcCheck = {
  dcCode: string;
  dcLabel: string;
  /** DC × SKU report rows compared, and those where KEHE's On PO matched the open HubSpot POs. */
  reports: number;
  matching: number;
  delivered: number;
  cancelled: number;
  unexplained: number;
  lead: DcLeadTime | null;
};

export type LabeledDelivery = PoDelivery & { dcLabel: string; sku: string };

export type KehePoReport = {
  checks: PoDcCheck[];
  events: PoEvent[];
  deliveries: LabeledDelivery[];
  leads: DcLeadTime[];
  openPos: OpenPo[];
  totals: { reports: number; matching: number; delivered: number; cancelled: number; unexplainedDrops: number; unexplainedRises: number };
};

/** The PO check per DC, the On PO events and the deliveries, from the matches of every DC × SKU. */
export function buildKehePoReport(
  matches: DcSkuPoMatch[],
  dcLabel: (code: string) => string,
  skuLabel: (upc: string) => string,
): KehePoReport {
  const events: PoEvent[] = [];
  for (const match of matches) {
    for (const interval of match.intervals) {
      const base = {
        dcCode: match.dcCode,
        dcLabel: dcLabel(match.dcCode),
        upc: match.upc,
        sku: skuLabel(match.upc),
        fromDate: interval.fromDate,
        toDate: interval.toDate,
        poDrop: interval.poDrop,
      };
      if (!interval.explained) {
        if (Math.abs(interval.unexplained) <= roundingFor(interval.unexplained)) continue;
        const kind = interval.unexplained > 0 ? "unexplained-drop" : "unexplained-rise";
        events.push({ ...base, kind, units: Math.abs(interval.unexplained), poNames: [] });
      } else if (interval.delivered.length) {
        const receipts = [...interval.delivered, ...interval.cancelled];
        events.push({ ...base, kind: "delivered", units: sum(interval.delivered), poNames: names(receipts) });
      } else if (interval.cancelled.length) {
        events.push({ ...base, kind: "cancelled", units: sum(interval.cancelled), poNames: names(interval.cancelled) });
      }
    }
  }
  events.sort((a, b) => a.toDate.localeCompare(b.toDate) || a.dcLabel.localeCompare(b.dcLabel) || a.sku.localeCompare(b.sku));

  const deliveries = deliveriesOf(matches).map((delivery) => ({
    ...delivery,
    dcLabel: dcLabel(delivery.dcCode),
    sku: skuLabel(delivery.upc),
  }));
  const leads = leadTimes(deliveries);
  const leadByDc = new Map(leads.map((lead) => [lead.dcCode, lead]));
  const byDc = new Map<string, PoDcCheck>();
  for (const match of matches) {
    const check = byDc.get(match.dcCode) ?? {
      dcCode: match.dcCode,
      dcLabel: dcLabel(match.dcCode),
      reports: 0,
      matching: 0,
      delivered: 0,
      cancelled: 0,
      unexplained: 0,
      lead: leadByDc.get(match.dcCode) ?? null,
    };
    check.reports += match.snapshots.length;
    check.matching += match.snapshots.filter((snapshot) => snapshot.matches).length;
    byDc.set(match.dcCode, check);
  }
  for (const event of events) {
    const check = byDc.get(event.dcCode);
    if (!check) continue;
    if (event.kind === "delivered") check.delivered += 1;
    else if (event.kind === "cancelled") check.cancelled += 1;
    else check.unexplained += 1;
  }
  const checks = [...byDc.values()].sort((a, b) => a.dcLabel.localeCompare(b.dcLabel));
  return {
    checks,
    events,
    deliveries,
    leads,
    openPos: [],
    totals: {
      reports: checks.reduce((total, check) => total + check.reports, 0),
      matching: checks.reduce((total, check) => total + check.matching, 0),
      delivered: events.filter((event) => event.kind === "delivered").length,
      cancelled: events.filter((event) => event.kind === "cancelled").length,
      unexplainedDrops: events.filter((event) => event.kind === "unexplained-drop").length,
      unexplainedRises: events.filter((event) => event.kind === "unexplained-rise").length,
    },
  };
}

function sum(receipts: { units: number }[]) {
  return receipts.reduce((total, receipt) => total + receipt.units, 0);
}

function names(receipts: { segment: { poName: string } }[]) {
  return [...new Set(receipts.map((receipt) => receipt.segment.poName))];
}

export type OpenPoLine = { upc: string; sku: string; units: number; ordered: number };

/** A KEHE PO not yet fully received or cancelled. */
export type OpenPo = {
  poId: string;
  poName: string;
  dcCode: string;
  dcLabel: string;
  poDate: string;
  shippedOn: string | null;
  /** HubSpot's stage. */
  stage: string;
  lines: OpenPoLine[];
  expected: { from: string; to: string; measured: boolean };
  /** KEHE's On PO shows the PO. */
  booked: boolean;
  partlyReceived: boolean;
  /** From today, set after the cache: days since the PO date, and Late past 6 weeks. */
  daysOpen: number | null;
  late: boolean;
};

/** One open PO line on a DC × SKU row. */
export type RowOpenPo = { poId: string; poName: string; units: number; from: string; to: string; measured: boolean };

/**
 * Open PO lines: active lines still open or not yet booked after the newest report, from the matched DC × SKU rows, plus
 * lines for a DC × SKU the stock report does not list yet. Grouped per PO, and per DC × SKU row (earliest first).
 */
export function openKehePos(input: {
  matches: DcSkuPoMatch[];
  outside: PoSegment[];
  pos: KehePo[];
  leads: DcLeadTime[];
  dcLabel: (code: string) => string;
  skuLabel: (upc: string) => string | null;
}): { openPos: OpenPo[]; byRow: Map<string, RowOpenPo[]> } {
  const poById = new Map(input.pos.map((po) => [po.objectId, po]));
  const leadByDc = new Map(input.leads.map((lead) => [lead.dcCode, lead]));
  const lines: { segment: PoSegment; remaining: number; booked: boolean }[] = [];
  for (const match of input.matches) {
    for (const state of match.segments) {
      if (state.segment.kind !== "active" || (state.status !== "open" && state.status !== "pending")) continue;
      if (state.remaining <= roundingFor(state.segment.units)) continue;
      lines.push({ segment: state.segment, remaining: state.remaining, booked: state.status === "open" });
    }
  }
  for (const segment of input.outside) {
    if (segment.kind === "active") lines.push({ segment, remaining: segment.units, booked: false });
  }
  const byPo = new Map<string, OpenPo>();
  const byRow = new Map<string, RowOpenPo[]>();
  for (const { segment, remaining, booked } of lines) {
    const po = poById.get(segment.poId);
    const expected = expectedArrival(segment.poDate, leadByDc.get(segment.dcCode));
    const sku =
      input.skuLabel(segment.upc) ?? po?.lines.find((line) => line.upc === segment.upc)?.masterSku ?? segment.upc;
    let open = byPo.get(segment.poId);
    if (!open) {
      open = {
        poId: segment.poId,
        poName: segment.poName,
        dcCode: segment.dcCode,
        dcLabel: input.dcLabel(segment.dcCode),
        poDate: segment.poDate,
        shippedOn: segment.shippedOn,
        stage: po ? poStageLabel(po) : "Unknown stage",
        lines: [],
        expected,
        booked: false,
        partlyReceived: false,
        daysOpen: null,
        late: false,
      };
      byPo.set(segment.poId, open);
    }
    open.lines.push({ upc: segment.upc, sku, units: remaining, ordered: segment.units });
    open.booked ||= booked;
    open.partlyReceived ||= remaining < segment.units - roundingFor(segment.units);
    const key = `${segment.dcCode}|${segment.upc}`;
    byRow.set(key, [
      ...(byRow.get(key) ?? []),
      { poId: segment.poId, poName: segment.poName, units: remaining, from: expected.from, to: expected.to, measured: expected.measured },
    ]);
  }
  for (const list of byRow.values()) list.sort((a, b) => a.from.localeCompare(b.from) || a.poName.localeCompare(b.poName));
  const openPos = [...byPo.values()].sort((a, b) => a.poDate.localeCompare(b.poDate) || a.poName.localeCompare(b.poName));
  return { openPos, byRow };
}
