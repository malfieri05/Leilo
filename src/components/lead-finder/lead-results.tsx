"use client";

import { useMemo, useState, type ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";
import { LeadTable } from "@/components/lead-finder/lead-table";
import { SlideToggle } from "@/components/slide-toggle";
import { saveCsv } from "@/components/table-csv";
import { COVERAGE_WARNING, LEAD_TYPE_NOTES, STATE_WARNING_CUSTOMERS } from "@/config/lead-finder";
import { matrixCsv } from "@/lib/export/table-csv";
import { areaColumns, csvRows, FILE_COLUMNS, possibleColumns, sortRows, storeColumns, winBackColumns, type LeadColumn, type Sort } from "@/lib/lead-finder/columns";
import { describeFilters } from "@/lib/lead-finder/filters";
import { RELIGION_GROUPS, type ReligionKey } from "@/lib/lead-finder/religion";
import type { Coverage, LeadReport } from "@/lib/lead-finder/report";
import type { SavedReport } from "@/lib/lead-finder/run";

const n = (value: number) => value.toLocaleString("en-US");
const NEAREST: Sort = { key: "miles", dir: "asc" };

export function LeadResults({ saved, report, map }: { saved: SavedReport; report: LeadReport; map: ReactNode }) {
  const [list, setList] = useState<"leads" | "possible" | "unlicensed" | "winBack">("leads");
  const [view, setView] = useState<"table" | "map">("table");
  const [facts, setFacts] = useState<"store" | "area">("store");
  const [sort, setSort] = useState<Sort>(NEAREST);
  const { counts, filters, licenseChecked: checked } = report;
  const store = useMemo(() => storeColumns(checked), [checked]);
  const area = useMemo(() => areaColumns(checked), [checked]);
  const possible = useMemo(() => possibleColumns(checked), [checked]);
  const winBack = useMemo(() => winBackColumns(checked), [checked]);

  const pick = (next: typeof list) => {
    setList(next);
    setSort(NEAREST);
  };
  const unlicensed = report.unlicensed ?? [];
  const title = list === "leads" ? "New leads" : list === "possible" ? "Possible existing accounts" : list === "unlicensed" ? "No license found" : "Win back";
  const download = () => {
    const rows =
      list === "leads" ? csvRows(sortRows(report.leads, [...store, ...area], sort), [...store, ...FILE_COLUMNS, ...area])
      : list === "possible" ? csvRows(sortRows(report.possible, possible, sort), [...possible, ...FILE_COLUMNS, ...area])
      : list === "unlicensed" ? csvRows(sortRows(unlicensed, store, sort), [...store, ...FILE_COLUMNS, ...area])
      : csvRows(sortRows(report.winBack, winBack, sort), [...winBack, ...FILE_COLUMNS]);
    saveCsv(`${title} ${filters.type} ${filters.state}`, matrixCsv([rows]));
  };

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-5">
      <div>
        <h4 className="font-display text-xl text-heading">{describeFilters(filters)}</h4>
        <p className="text-xs text-muted [overflow-wrap:anywhere]">
          Run {new Date(saved.ranAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" })} by {saved.ranBy}. Kept as it was on that day.
        </p>
      </div>
      <CoverageNote coverage={report.coverage} type={filters.type} state={filters.state} />
      <p className="text-sm text-muted">
        {n(counts.listings)} {checked ? "" : "open "}{filters.type} listings fit these filters.{" "}
        {[
          checked ? `${n(counts.noLicense)} left out with no active license found at the address (those not in HubSpot are listed apart)` : "",
          counts.repeats ? `${n(counts.repeats)} repeats of the same store` : "",
          `${n(counts.inHubSpot)} already in HubSpot`,
          `${n(counts.pastCustomers)} matched to Past Customers`,
          `${n(report.possible.length)} set aside as possible existing accounts`,
        ].filter(Boolean).join(", ")}
        . {n(counts.leads)} new leads are left, counted as LOCATIONS.
        {counts.leads > report.leads.length ? ` Showing the ${n(report.leads.length)} nearest to a customer. Add a county or city to see the rest.` : ""}
        {checked ? "" : " Licenses are not checked for this state and type."}
        {report.unchecked ? ` ${n(report.unchecked)} HubSpot ${report.unchecked === 1 ? "company" : "companies"} in ${filters.state} ${report.unchecked === 1 ? "has" : "have"} no address, so a lead could be one of them.` : ""}
        {report.uncheckedNoState ? ` Another ${n(report.uncheckedNoState)} have no address or state.` : ""}
        {report.partnerGaps?.length ? ` The area of ${report.partnerGaps.join(", ")} is only partly on the map, so some stores may show no DSD partner.` : ""}
      </p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="max-w-full overflow-x-auto">
          <SlideToggle
            size="compact"
            label="List"
            value={list}
            options={[
              { id: "leads" as const, label: `New leads (${n(report.leads.length)})` },
              { id: "possible" as const, label: `Possible existing account (${n(report.possible.length)})` },
              ...(report.unlicensed ? [{ id: "unlicensed" as const, label: `No license found (${n(unlicensed.length)})` }] : []),
              { id: "winBack" as const, label: `Win back (${n(report.winBack.length)})` },
            ]}
            onChange={pick}
          />
        </div>
        <SlideToggle size="compact" label="View" value={view} options={[{ id: "table" as const, label: "Table" }, { id: "map" as const, label: "Map" }]} onChange={setView} />
        {view === "table" && list === "leads" ? (
          <SlideToggle
            size="compact"
            label="Columns"
            value={facts}
            options={[{ id: "store" as const, label: "Store details" }, { id: "area" as const, label: "Area facts" }]}
            onChange={(next) => {
              setFacts(next);
              setSort(NEAREST);
            }}
          />
        ) : null}
        <button type="button" className="btn btn-secondary btn-sm sm:ml-auto" onClick={download}>Download CSV</button>
      </div>

      {view === "map" ? (
        <>
          <p className="text-sm text-muted">The map shows every list at once{report.unlicensed ? ", except No license found" : ""}.</p>
          {map}
        </>
      ) : list === "leads" ? (
        <Rows rows={report.leads} columns={facts === "store" ? store : area} sort={sort} onSort={setSort} label={title} wide empty="No new leads fit these filters." />
      ) : list === "possible" ? (
        <>
          <p className="text-sm text-muted">These look like a company already in HubSpot, but the name or address is not a sure match. Check before calling.</p>
          <Rows rows={report.possible} columns={possible} sort={sort} onSort={setSort} label={title} wide empty="No uncertain matches." />
        </>
      ) : list === "unlicensed" ? (
        <>
          <p className="text-sm text-muted">Listed as open, not in HubSpot, but no active license was found for them in the state file, so they are not counted as leads. Some may be real stores the license file writes differently. Check before calling.{(report.unlicensedTotal ?? 0) > unlicensed.length ? ` Showing the ${n(unlicensed.length)} nearest to a customer of ${n(report.unlicensedTotal!)}.` : ""}</p>
          <Rows rows={unlicensed} columns={store} sort={sort} onSort={setSort} label={title} wide empty="Every listing had a license or was already in HubSpot." />
        </>
      ) : (
        <>
          <p className="text-sm text-muted">Past Customers of this Industry Type here, and any Past Customer matched to a listing. They are not counted as new leads. Area and chain filters do not apply to stores the store data does not list.</p>
          <Rows rows={report.winBack} columns={winBack} sort={sort} onSort={setSort} label={title} wide empty="No Past Customers fit these filters." />
        </>
      )}
      <ReligionTable report={report} />
    </div>
  );
}

function Rows<T extends LeadReport["leads"][number] | LeadReport["winBack"][number]>({ rows, columns, sort, onSort, label, wide, empty }: {
  rows: T[]; columns: LeadColumn<T>[]; sort: Sort; onSort: (sort: Sort) => void; label: string; wide?: boolean; empty: string;
}) {
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);
  if (!rows.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return <LeadTable rows={sorted} columns={columns} sort={sort} onSort={onSort} label={label} wide={wide} />;
}

function CoverageNote({ coverage, type, state }: { coverage: Coverage; type: LeadReport["filters"]["type"]; state: string }) {
  const { found, customers, stateFound, stateCustomers, stateLicensed } = coverage;
  if (!customers) return <p className="text-sm text-muted">We have no current {type} customers to check the store data against.</p>;
  const share = found / customers;
  const low = share < COVERAGE_WARNING || (stateCustomers >= STATE_WARNING_CUSTOMERS && (stateLicensed ?? stateFound) / stateCustomers < COVERAGE_WARNING);
  return (
    <div className={`rounded-2xl border px-4 py-3 text-sm ${low ? "border-[color:var(--badge-warning-text)] bg-[color:var(--badge-warning-bg)] text-[color:var(--badge-warning-text)]" : "border-line text-muted"}`}>
      <span>
        {low ? <strong className="font-semibold">Many stores may be missing. </strong> : null}
        The store data has {Math.round(share * 100)}% of our current {type} customers ({n(found)} of {n(customers)} LOCATIONS)
        {stateCustomers ? `, and ${Math.round((100 * stateFound) / stateCustomers)}% of those in ${state} (${n(stateFound)} of ${n(stateCustomers)})` : `. We have none in ${state}`}.
        {stateLicensed != null && stateFound ? ` The license check confirms ${n(stateLicensed)} of those ${n(stateFound)}.` : ""}{" "}
      </span>
      <InfoTip
        text={`Current customers with this Industry Type on the Retailer Map, matched by name and address to listings of the type. Warns under ${COVERAGE_WARNING * 100}% nationwide or, with ${STATE_WARNING_CUSTOMERS} or more customers there, in the state. Where licenses are checked, only confirmed stores count toward the state figure. This type covers: ${LEAD_TYPE_NOTES[type]}`}
        title="How this is counted"
        ariaLabel="How coverage is counted"
      />
    </div>
  );
}

function ReligionTable({ report }: { report: LeadReport }) {
  const counties = report.counties.filter((county) => county.religion);
  if (!counties.length) return report.filters.state === "CT" && report.counties.length ? <p className="text-xs text-muted">Religion figures are not available for Connecticut, which has changed its counties since 2020.</p> : null;
  const columns: { key: ReligionKey; label: string }[] = [...RELIGION_GROUPS, { key: "other", label: "All other" }, { key: "total", label: "All groups" }];
  return (
    <details className="rounded-2xl border border-line px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-heading">Religion by county <span className="font-normal text-muted">background only</span></summary>
      <p className="mt-2 text-xs text-muted">
        Members and regular attenders as a percent of each county&apos;s people in 2020. It describes whole counties, not stores or their customers, and it does not filter or order the leads. People are counted where they worship, so a county can pass 100%.
      </p>
      <div className="ark-scroll-panel mt-3">
        <table className="data-table w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr>
              <th scope="col">County</th>
              <th scope="col" className="text-right">Leads</th>
              {columns.map((column) => <th key={column.key} scope="col" className="text-right">{column.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {counties.map((county) => (
              <tr key={county.name}>
                <td>{county.name}</td>
                <td className="text-right tabular-nums">{n(county.leads)}</td>
                {columns.map((column) => <td key={column.key} className="text-right tabular-nums">{county.religion?.[column.key].toFixed(1)}%</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
