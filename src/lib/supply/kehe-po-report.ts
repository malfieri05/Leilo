import { roundingFor, deliveriesOf, leadTimes, type DcLeadTime, type DcSkuPoMatch, type PoDelivery } from "@/lib/supply/kehe-po-match";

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
