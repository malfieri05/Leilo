import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { TableCsv } from "@/components/table-csv";
import { hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import type { DcSupplyResult } from "@/lib/supply/dc-supply-load";
import { formatShortDay } from "@/lib/supply/dc-supply-format";
import { DC_SUPPLY_TIPS } from "@/lib/supply/dc-supply-tips";
import type { KehePoReport, PoEvent } from "@/lib/supply/kehe-po-report";

/** The KEHE PO check on Stock Status: On PO against HubSpot POs per DC, unexplained changes, deliveries. */
export function KehePoCheckFor({ result }: { result: DcSupplyResult }) {
  if (result.state !== "ready" || !result.data.po || result.data.rows.length === 0) return null;
  return (
    <KehePoCheck
      report={result.data.po}
      historyStart={result.data.historyStart}
      latestDate={result.data.latestDate}
    />
  );
}

const number = (value: number) => Math.round(value).toLocaleString("en-US");

export function KehePoCheck({ report, historyStart, latestDate }: { report: KehePoReport; historyStart: string | null; latestDate: string | null }) {
  const { totals } = report;
  const unexplained = report.events.filter((event) => event.kind === "unexplained-drop" || event.kind === "unexplained-rise");
  return (
    <Panel
      variant="refined"
      title="KEHE POs against the stock reports"
      infoTip={DC_SUPPLY_TIPS.poCheck}
      csv={<TableCsv title="KEHE POs against the stock reports" />}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          {formatShortDay(historyStart)} to {formatShortDay(latestDate)}: KEHE&apos;s On PO matched the open HubSpot POs in{" "}
          <span className="font-semibold text-heading">{number(totals.matching)}</span> of {number(totals.reports)} DC × SKU
          reports. Deliveries matched to a HubSpot PO: <span className="font-semibold text-heading">{totals.delivered}</span>;
          cancellations: <span className="font-semibold text-heading">{totals.cancelled}</span>. On PO fell more than the POs explain{" "}
          <span className="font-semibold text-heading">{totals.unexplainedDrops}</span> times and rose with no HubSpot PO{" "}
          <span className="font-semibold text-heading">{totals.unexplainedRises}</span> times.
        </p>
        <div className="overflow-x-auto">
          <table className="data-table w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col">DC</th>
                <Th label="On PO matched" tip={DC_SUPPLY_TIPS.poMatched} />
                <Th label="Deliveries" tip={DC_SUPPLY_TIPS.poDeliveries} />
                <Th label="Cancelled" tip={DC_SUPPLY_TIPS.poCancellations} />
                <Th label="Unexplained" tip={DC_SUPPLY_TIPS.poUnexplained} />
                <Th label="Lead time" tip={DC_SUPPLY_TIPS.leadTime} />
              </tr>
            </thead>
            <tbody>
              {report.checks.map((check) => (
                <tr key={check.dcCode}>
                  <td>{check.dcLabel}</td>
                  <td className="text-right tabular-nums">
                    {check.matching} of {check.reports}
                  </td>
                  <td className="text-right tabular-nums">{check.delivered}</td>
                  <td className="text-right tabular-nums">{check.cancelled}</td>
                  <td className={`text-right tabular-nums ${check.unexplained ? "text-hibiscus" : ""}`}>{check.unexplained}</td>
                  <td className="text-right tabular-nums">
                    {check.lead?.typicalDays != null ? (
                      <>
                        {check.lead.typicalDays} days
                        <span className="block text-xs text-muted">
                          {check.lead.deliveries} {check.lead.deliveries === 1 ? "PO" : "POs"}
                          {check.lead.minDays !== check.lead.maxDays ? `, ${check.lead.minDays} to ${check.lead.maxDays}` : ""}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {unexplained.length ? <UnexplainedTable events={unexplained} /> : null}
        {report.deliveries.length ? <DeliveriesTable report={report} /> : null}
      </div>
    </Panel>
  );
}

function Th({ label, tip }: { label: string; tip: string }) {
  return (
    <th scope="col" className="text-right">
      <span className="inline-flex items-center gap-1">
        {label}
        <InfoTip text={tip} ariaLabel={`About ${label}`} />
      </span>
    </th>
  );
}

function UnexplainedTable({ events }: { events: PoEvent[] }) {
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer font-semibold text-heading">
        On PO changes no HubSpot PO explains ({events.length})
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="data-table w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">Reports</th>
              <th scope="col">DC</th>
              <th scope="col">SKU</th>
              <th scope="col" className="text-right">
                On PO change
              </th>
              <th scope="col" className="text-right">
                Unexplained
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={`${event.dcCode}-${event.upc}-${event.toDate}`}>
                <td className="whitespace-nowrap">
                  {formatShortDay(event.fromDate)} to {formatShortDay(event.toDate)}
                </td>
                <td>{event.dcLabel}</td>
                <td>{event.sku}</td>
                <td className="text-right tabular-nums">{signed(-event.poDrop)}</td>
                <td className="text-right tabular-nums">
                  {event.kind === "unexplained-drop" ? `${number(event.units)} fewer` : `${number(event.units)} more`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function DeliveriesTable({ report }: { report: KehePoReport }) {
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer font-semibold text-heading">Deliveries matched to a PO ({report.deliveries.length} lines)</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="data-table w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">PO</th>
              <th scope="col">DC</th>
              <th scope="col">SKU</th>
              <th scope="col" className="text-right">
                Units
              </th>
              <th scope="col">PO date</th>
              <th scope="col">Received by</th>
              <th scope="col" className="text-right">
                Days
              </th>
            </tr>
          </thead>
          <tbody>
            {report.deliveries.map((delivery) => {
              const url = hubspotOrderRecordUrl(delivery.poId);
              return (
                <tr key={`${delivery.poId}-${delivery.upc}-${delivery.receivedOn}`}>
                  <td className="whitespace-nowrap">
                    {url ? (
                      <a href={url} target="_blank" rel="noreferrer" className="text-link underline">
                        {delivery.poName}
                      </a>
                    ) : (
                      delivery.poName
                    )}
                    {delivery.partial ? <span className="ml-1 text-xs text-muted">partial</span> : null}
                  </td>
                  <td>{delivery.dcLabel}</td>
                  <td>{delivery.sku}</td>
                  <td className="text-right tabular-nums">{number(delivery.units)}</td>
                  <td className="whitespace-nowrap">{formatShortDay(delivery.poDate)}</td>
                  <td className="whitespace-nowrap">{formatShortDay(delivery.receivedOn)}</td>
                  <td className="text-right tabular-nums">{delivery.leadDays}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function signed(value: number) {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "−"}${number(Math.abs(value))}`;
}
