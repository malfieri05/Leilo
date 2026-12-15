import type { ReactNode } from "react";
import Link from "next/link";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import type {
  LtlLane,
  LtlRow,
  SampleOrderRow,
  SampleOrdersLane,
  TrackingLane,
  TrackingOverview,
  TrackingRow,
} from "@/lib/sources/tracking-overview";
import { carrierTrackingUrl } from "@/lib/sources/fields";
import { ltlSheetEditUrl } from "@/lib/sources/ltl/sheet-config";

export function TrackingView({ report }: { report: Extract<TrackingOverview, { state: "ready" }> }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-lagoon/35 bg-foam px-4 py-3 text-sm text-heading sm:px-5">
        <Link href="/sources" className="font-semibold text-link underline underline-offset-2">
          Link ShipStation
        </Link>
        <span className="text-muted">
          {" "}
          on Sources (API key + secret) and run a sync so sample and POS tracking can populate from Shopify order
          names.
        </span>
      </div>
      <p className="text-sm text-muted">
        Shopify {when(report.shopifySyncedAt)}. ShipStation {when(report.shipstationSyncedAt)}. LTL sheet{" "}
        {when(report.sheetsSyncedAt)}.{" "}
        <Link href="/sources" className="font-semibold text-heading underline">
          Sync on Sources
        </Link>
        . Sample and POS or merch tracking come from ShipStation when it matches the Shopify order name. Samples and LTL
        orders stay on this page when the ship date is within the last two months. POS rows leave 21 days after
        delivery.
      </p>
      <TrackingPanel
        title="POS tracking"
        lane={report.pos}
        empty='No open POS or merch shipments. Sync Shopify and ShipStation. Shopify orders tagged "POS" or "merch" (whole tag) show here until 21 days after delivery.'
      />
      <SampleTrackingPanel lane={report.sampleOrders} shopifySyncedAt={report.shopifySyncedAt} />
      <LtlTrackingPanel lane={report.ltl} sheetSyncedAt={report.sheetsSyncedAt} />
    </div>
  );
}

function LtlTrackingPanel({ lane, sheetSyncedAt }: { lane: LtlLane; sheetSyncedAt: string | null }) {
  const sheetUrl = ltlSheetEditUrl();
  const action = lane.total === 0 ? "None in 2 months" : shown(lane.rows.length, lane.total);
  return (
    <Panel title="LTL tracking" action={action}>
      {lane.rows.length === 0 ? (
        <p className="text-sm text-muted">
          {sheetSyncedAt
            ? "No B- orders with a ship date in the last two months. Sync Google Sheets on Sources so Ship, Land, BOL, and PRO are stored."
            : "Sync Google Sheets on Sources. LTL rows come from the BOLs for TLs tab; only B- or #B- order ids are kept."}
        </p>
      ) : (
        <ScrollRegion tall>
          <div className="overflow-x-auto pr-1">
            <table className="w-full min-w-[980px] text-center text-sm">
              <thead className="text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="pb-3 font-medium">Order #</th>
                  <th className="pb-3 font-medium">Ship</th>
                  <th className="pb-3 font-medium">Land</th>
                  <th className="pb-3 font-medium">Transit time</th>
                  <th className="pb-3 font-medium">Carrier</th>
                  <th className="pb-3 font-medium">BOL</th>
                  <th className="pb-3 font-medium">PRO</th>
                  <th className="pb-3 font-medium">Tracking</th>
                  <th className="pb-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {lane.rows.map((row) => (
                  <tr key={row.reference} className="border-t border-line align-top">
                    <td className="py-3 font-medium">{row.reference}</td>
                    <td className="py-3 text-muted">{formatShipDate(row.shipDate)}</td>
                    <td className="py-3 text-muted">{formatShipDate(row.landDate)}</td>
                    <td className="py-3 text-muted">{transitLabel(row.transitDays)}</td>
                    <td className="py-3">{row.carrier ?? "—"}</td>
                    <td className="py-3">{row.bol ?? "—"}</td>
                    <td className="py-3">{row.proNumber ?? "—"}</td>
                    <td className="py-3">
                      <LtlTrackingLink row={row} />
                    </td>
                    <td className="py-3">{statusLabel(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ScrollRegion>
      )}
      {sheetUrl ? (
        <div className="mt-4 border-t border-line pt-4">
          <a href={sheetUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-heading underline">
            BOLs for TLs workbook
            <span aria-hidden className="text-muted">
              {" "}
              ↗
            </span>
          </a>
        </div>
      ) : null}
    </Panel>
  );
}

function SampleTrackingPanel({ lane, shopifySyncedAt }: { lane: SampleOrdersLane; shopifySyncedAt: string | null }) {
  const action =
    lane.total === 0
      ? shopifySyncedAt
        ? "None in 2 months"
        : "Sync Shopify"
      : shown(lane.rows.length, lane.total);
  return (
    <Panel title="Sample tracking" action={action}>
      {lane.rows.length === 0 ? (
        <p className="text-sm text-muted">
          Shopify wholesale orders tagged <span className="font-medium text-heading">sample</span> and shipped in the
          last two months. ShipStation adds tracking when the order name matches.
        </p>
      ) : (
        <ScrollRegion tall>
          <div className="overflow-x-auto pr-1">
            <table className="w-full min-w-[860px] text-center text-sm">
              <thead className="text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="pb-3 font-medium">Order</th>
                  <th className="pb-3 font-medium">Company</th>
                  <th className="pb-3 font-medium">Account</th>
                  <th className="pb-3 font-medium">Ship date</th>
                  <th className="pb-3 font-medium">Items</th>
                  <th className="pb-3 font-medium">Shipment</th>
                  <th className="pb-3 font-medium">Tracking</th>
                </tr>
              </thead>
              <tbody>
                {lane.rows.map((row) => (
                  <tr key={row.reference} className="border-t border-line align-top">
                    <td className="py-3 font-medium">{row.reference}</td>
                    <td className="py-3">{row.company ?? "—"}</td>
                    <td className="py-3">{row.account ?? "—"}</td>
                    <td className="py-3 text-muted">{formatShipDate(row.shipDate)}</td>
                    <td className="py-3 text-muted">{row.items ?? "—"}</td>
                    <td className="py-3">
                      {row.shipmentStatus ? (
                        <>
                          <span>{statusLabel(row.shipmentStatus)}</span>
                          {row.carrier ? <span className="block text-xs text-muted">{row.carrier}</span> : null}
                        </>
                      ) : (
                        <span className="text-muted">No ShipStation link</span>
                      )}
                    </td>
                    <td className="py-3">
                      <SampleTrackingLink row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ScrollRegion>
      )}
    </Panel>
  );
}

function LtlTrackingLink({ row }: { row: LtlRow }) {
  const href = trackingHref(row.trackingUrl, row.trackingNumber, row.carrier);
  if (!href) return <span className="text-muted">{row.trackingNumber ?? "—"}</span>;
  return (
    <a href={href} className="font-semibold text-heading underline" target="_blank" rel="noreferrer">
      {row.trackingNumber || "Track"}
    </a>
  );
}

function transitLabel(days: number | null) {
  if (days == null) return "—";
  return days === 1 ? "1 day" : `${days} days`;
}

function SampleTrackingLink({ row }: { row: SampleOrderRow }) {
  const href = trackingHref(row.trackingUrl, row.trackingNumber, row.carrier);
  if (!href) return <span className="text-muted">{row.trackingNumber ?? "—"}</span>;
  return (
    <a href={href} className="font-semibold text-heading underline" target="_blank" rel="noreferrer">
      {row.trackingNumber || "Track"}
    </a>
  );
}

function formatShipDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function TrackingPanel({
  title,
  lane,
  empty,
  foot,
}: {
  title: string;
  lane: TrackingLane;
  empty: string;
  foot?: ReactNode;
}) {
  const action = lane.total === 0 ? "None open" : shown(lane.rows.length, lane.total);
  return (
    <Panel title={title} action={action}>
      {lane.rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-center text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="pb-3 font-medium">Reference</th>
                <th className="pb-3 font-medium">Destination</th>
                <th className="pb-3 font-medium">Carrier</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium">Tracking</th>
                <th className="pb-3 font-medium">Relevant until</th>
              </tr>
            </thead>
            <tbody>
              {lane.rows.map((row, index) => (
                <tr key={`${row.reference}-${index}`} className="border-t border-line">
                  <td className="py-3 font-medium">{row.reference}</td>
                  <td className="py-3">{row.destination ?? "—"}</td>
                  <td className="py-3">{row.carrier ?? "—"}</td>
                  <td className="py-3">{statusLabel(row.status)}</td>
                  <td className="py-3">
                    <TrackingLink row={row} />
                  </td>
                  <td className="py-3 text-muted">{row.relevantUntil ?? "Until delivered"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {foot ? <div className="mt-4 border-t border-line pt-4">{foot}</div> : null}
    </Panel>
  );
}

function TrackingLink({ row }: { row: TrackingRow }) {
  const href = linkHref(row);
  if (!href) return <span className="text-muted">{row.trackingNumber ?? "—"}</span>;
  return (
    <a href={href} className="font-semibold text-heading underline" target="_blank" rel="noreferrer">
      {row.trackingNumber || "Track"}
    </a>
  );
}

function linkHref(row: TrackingRow) {
  return trackingHref(row.trackingUrl, row.trackingNumber, row.carrier);
}

function trackingHref(
  trackingUrl: string | null,
  trackingNumber: string | null,
  carrier: string | null,
) {
  if (trackingUrl && /^https?:/i.test(trackingUrl)) return trackingUrl;
  if (trackingNumber && /^https?:/i.test(trackingNumber)) return trackingNumber;
  return carrierTrackingUrl(carrier, trackingNumber);
}

function statusLabel(status: string) {
  if (status === "in_transit") return "In transit";
  if (status === "delivered") return "Delivered";
  return status;
}

function shown(count: number, total: number) {
  if (total > count) return `${count} of ${total}`;
  return String(total);
}

function when(value: string | null) {
  if (!value) return "not synced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
