import { KEHE_PO_LEAD_DAYS } from "@/config/kehe-po";
import { Panel } from "@/components/panel";
import { TableCsv } from "@/components/table-csv";
import { hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import type { DcSupplyResult } from "@/lib/supply/dc-supply-load";
import { formatShortDay } from "@/lib/supply/dc-supply-format";
import { DC_SUPPLY_TIPS } from "@/lib/supply/dc-supply-tips";
import type { OpenPo } from "@/lib/supply/kehe-po-report";

/** Open KEHE POs on Stock Status: what is on order, when it should arrive, and which POs are late. */
export function KeheOpenPosFor({ result }: { result: DcSupplyResult }) {
  if (result.state !== "ready" || !result.data.po) return null;
  return <KeheOpenPos openPos={result.data.po.openPos} />;
}

const number = (value: number) => Math.round(value).toLocaleString("en-US");
const LATE_WEEKS = KEHE_PO_LEAD_DAYS.max / 7;
const DEFAULT_WINDOW = `${KEHE_PO_LEAD_DAYS.min / 7} to ${LATE_WEEKS} weeks`;

export function KeheOpenPos({ openPos }: { openPos: OpenPo[] }) {
  const late = openPos.filter((po) => po.late).length;
  const units = openPos.reduce((sum, po) => sum + po.lines.reduce((lineSum, line) => lineSum + line.units, 0), 0);
  return (
    <Panel variant="refined" title="Open KEHE POs" infoTip={DC_SUPPLY_TIPS.openPos} csv={<TableCsv title="Open KEHE POs" />}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          <span className="font-semibold text-heading">{openPos.length}</span> {openPos.length === 1 ? "PO" : "POs"} not yet received,{" "}
          {number(units)} units
          {late ? (
            <>
              ; <span className="font-semibold text-hibiscus">{late} late</span> (open more than {LATE_WEEKS} weeks)
            </>
          ) : null}
          .
        </p>
        {openPos.length ? (
          <div className="overflow-x-auto">
            <table className="data-table w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr>
                  <th scope="col">PO</th>
                  <th scope="col">DC</th>
                  <th scope="col">SKU lines</th>
                  <th scope="col">PO date</th>
                  <th scope="col">Expected arrival</th>
                  <th scope="col" className="text-right">
                    Days open
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {openPos.map((po) => (
                  <OpenPoRow key={po.poId} po={po} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

function OpenPoRow({ po }: { po: OpenPo }) {
  const url = hubspotOrderRecordUrl(po.poId);
  return (
    <tr>
      <td className="whitespace-nowrap align-top">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="text-link underline">
            {po.poName}
          </a>
        ) : (
          po.poName
        )}
      </td>
      <td className="whitespace-nowrap align-top">{po.dcLabel}</td>
      <td className="align-top">
        {po.lines.map((line) => (
          <span key={line.upc} className="block whitespace-nowrap">
            {line.sku} <span className="tabular-nums text-muted">× {number(line.units)}</span>
            {line.units < line.ordered ? <span className="text-xs text-muted"> of {number(line.ordered)}</span> : null}
          </span>
        ))}
      </td>
      <td className="whitespace-nowrap align-top">{formatShortDay(po.poDate)}</td>
      <td className="whitespace-nowrap align-top">
        {formatShortDay(po.expected.from)} to {formatShortDay(po.expected.to)}
        <span className="block text-xs text-muted">{po.expected.measured ? "DC's measured lead time" : DEFAULT_WINDOW}</span>
      </td>
      <td className="text-right align-top tabular-nums">{po.daysOpen ?? "—"}</td>
      <td className="align-top">
        <span className="flex flex-wrap gap-1">
          {po.late ? <span className="badge badge-bad whitespace-nowrap">Late</span> : null}
          <span className="badge badge-neutral whitespace-nowrap">{po.stage}</span>
          {po.partlyReceived ? <span className="badge badge-neutral whitespace-nowrap">Partly received</span> : null}
          {!po.booked ? <span className="badge badge-warning whitespace-nowrap">Not on KEHE&apos;s PO yet</span> : null}
        </span>
      </td>
    </tr>
  );
}
