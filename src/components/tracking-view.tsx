import type { ReactNode } from "react";
import Link from "next/link";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import type {
  SampleOrderRow,
  SampleOrdersLane,
  TrackingLane,
  TrackingOverview,
  TrackingRow,
} from "@/lib/sources/tracking-overview";
import { ltlSheetEditUrl } from "@/lib/sources/ltl/sheet-config";

export function TrackingView({ report }: { report: Extract<TrackingOverview, { state: "ready" }> }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Shopify {when(report.shopifySyncedAt)}. ShipStation {when(report.shipstationSyncedAt)}. LTL sheet{" "}
        {when(report.sheetsSyncedAt)}.{" "}
        <Link href="/sources" className="font-semibold text-heading underline">
          Sync on Sources
        </Link>
        . Sample orders list every tagged Shopify order. POS and LTL lines drop off 21 days after delivery.
      </p>
      <TrackingPanel
        title="POS tracking"
        lane={report.pos}
        empty="No open POS or merch shipments. Sync Shopify and ShipStation. Orders tagged POS, merch, or merchandise show up here."
      />
      <SampleTrackingPanel lane={report.sampleOrders} shopifySyncedAt={report.shopifySyncedAt} />
      <LtlTrackingPanel lane={report.ltl} sheetSyncedAt={report.sheetsSyncedAt} />
    </div>
  );
}

function LtlTrackingPanel({ lane, sheetSyncedAt }: { lane: TrackingLane; sheetSyncedAt: string | null }) {
  const sheetUrl = ltlSheetEditUrl();
  return (
    <TrackingPanel
      title="LTL tracking"
      lane={lane}
      foot={
        sheetUrl ? (
          <a
            href={sheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-heading underline"
          >
            BOLs for TLs workbook
            <span aria-hidden className="text-muted">
              {" "}
              ↗
            </span>
          </a>
        ) : null
      }
      empty={
        sheetSyncedAt
          ? "No open B- LTL lines in the 21-day window. Sync Google Sheets on Sources to refresh the BOLs for TLs tab."
          : "Sync Google Sheets on Sources. LTL rows come from the BOLs for TLs tab; only B- or #B- order ids in column A are kept."
      }
    />
  );
}

function SampleTrackingPanel({ lane, shopifySyncedAt }: { lane: SampleOrdersLane; shopifySyncedAt: string | null }) {
  const action =
    lane.total === 0
      ? shopifySyncedAt
        ? "None yet"
        : "Sync Shopify"
      : shown(lane.rows.length, lane.total);
  return (
    <Panel title="Sample tracking" action={action}>
      {lane.rows.length === 0 ? (
        <p className="text-sm text-muted">
          Running list of wholesale orders tagged <span className="font-medium text-heading">Sample</span> in Shopify.
          Sync Shopify on Sources to refresh.
        </p>
      ) : (
        <ScrollRegion tall>
          <div className="overflow-x-auto pr-1">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="pb-3 font-medium">Order</th>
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

function SampleTrackingLink({ row }: { row: SampleOrderRow }) {
  const href =
    row.trackingUrl && /^https?:/i.test(row.trackingUrl)
      ? row.trackingUrl
      : row.trackingNumber && /^https?:/i.test(row.trackingNumber)
        ? row.trackingNumber
        : null;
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
          <table className="w-full min-w-[720px] text-left text-sm">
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
  if (row.trackingUrl && /^https?:/i.test(row.trackingUrl)) return row.trackingUrl;
  if (row.trackingNumber && /^https?:/i.test(row.trackingNumber)) return row.trackingNumber;
  return null;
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
