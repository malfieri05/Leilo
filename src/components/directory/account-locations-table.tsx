"use client";

import { useState } from "react";
import { DataTable, NameLink, StatusBadge, Td } from "@/components/directory/directory-ui";
import { formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { sortLocationRecords, type LocationSortKey } from "@/lib/directory/account-view";
import type { LocationRecord } from "@/lib/metric-records-model";

const FIRST_ROWS = 25;
const TEXT_COLUMNS: LocationSortKey[] = ["name", "state", "status"];

/** Every location of the account. Sorts in the browser, because the page already holds all the rows. */
export function AccountLocationsTable({ rows, revenueHeader }: { rows: LocationRecord[]; revenueHeader: string }) {
  const [sort, setSort] = useState<{ key: LocationSortKey; dir: "asc" | "desc" }>({ key: "revenue", dir: "desc" });
  const [showAll, setShowAll] = useState(false);
  const columns: { key: LocationSortKey; label: string; right?: boolean }[] = [
    { key: "name", label: "Location" },
    { key: "state", label: "State" },
    { key: "status", label: "Status" },
    { key: "lastOrderDate", label: "Last order" },
    { key: "revenue", label: revenueHeader, right: true },
    { key: "skus", label: "Can PODs", right: true },
    { key: "mixPods", label: "Kava powder PODs", right: true },
    { key: "extractPods", label: "Kava extract PODs", right: true },
    { key: "flakesPods", label: "Kava flakes PODs", right: true },
  ];
  const sorted = sortLocationRecords(rows, sort.key, sort.dir);
  const visible = showAll ? sorted : sorted.slice(0, FIRST_ROWS);

  function toggle(key: LocationSortKey) {
    if (sort.key === key) setSort({ key, dir: sort.dir === "asc" ? "desc" : "asc" });
    else setSort({ key, dir: TEXT_COLUMNS.includes(key) ? "asc" : "desc" });
  }

  return (
    <>
      <DataTable>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={column.right ? "text-right" : ""}
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button type="button" className="uppercase hover:text-heading" onClick={() => toggle(column.key)}>
                    {column.label}
                    {active ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row.id}>
              <Td>
                <NameLink href={`/locations/${row.id}`}>{row.name}</NameLink>
              </Td>
              <Td muted>{row.state || "—"}</Td>
              <Td>
                {row.status || row.hasOrdered ? (
                  <StatusBadge status={row.status} />
                ) : (
                  <span className="text-muted">Never ordered</span>
                )}
              </Td>
              <Td>{formatDay(row.lastOrderDate || null)}</Td>
              <Td right>{formatMoney(row.revenue)}</Td>
              <Td right>{row.skus === 0 && row.cansUnreported ? <span className="text-muted">Flavors not reported</span> : formatCount(row.skus)}</Td>
              <Td right>{formatCount(row.mixPods)}</Td>
              <Td right>{formatCount(row.extractPods)}</Td>
              <Td right>{formatCount(row.flakesPods)}</Td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      {rows.length > FIRST_ROWS ? (
        <button
          type="button"
          onClick={() => setShowAll((current) => !current)}
          className="mt-4 text-sm font-medium text-heading underline"
        >
          {showAll ? `Show the first ${FIRST_ROWS}` : `Show all ${formatCount(rows.length)} locations`}
        </button>
      ) : null}
    </>
  );
}
