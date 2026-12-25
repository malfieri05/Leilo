"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";
import { ScrollRows } from "@/components/scroll-rows";
import { webLink, type LeadColumn, type Sort } from "@/lib/lead-finder/columns";
import type { Lead, WinBack } from "@/lib/lead-finder/report";

type Row = Lead | WinBack;

export function LeadTable<T extends Row>({
  rows,
  columns,
  sort,
  onSort,
  label,
  wide,
}: {
  /** Already sorted. */
  rows: T[];
  columns: LeadColumn<T>[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  label: string;
  wide?: boolean;
}) {
  return (
    <div className="ark-scroll-panel" style={{ maxHeight: "min(70vh, 44rem)" }} tabIndex={0} role="region" aria-label={label}>
      <table className={`data-table w-full text-left text-sm [&_:is(th,td):first-child]:min-w-[11rem] ${wide ? "min-w-[1500px]" : "min-w-[1200px]"}`}>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th key={column.key} scope="col" className={column.right ? "text-right" : ""} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                  <span className={`inline-flex items-center gap-1.5 ${column.right ? "justify-end" : ""}`}>
                    <button
                      type="button"
                      className="whitespace-nowrap hover:text-heading"
                      title={`Sort by ${column.label}`}
                      onClick={() => onSort({ key: column.key, dir: active && sort.dir === "asc" ? "desc" : "asc" })}
                    >
                      {column.label}
                      {active ? <span aria-hidden> {sort.dir === "asc" ? "↑" : "↓"}</span> : null}
                    </button>
                    {column.tip ? <InfoTip text={column.tip} ariaLabel={`About ${column.label}`} placement={column.right ? "below-end" : "below"} /> : null}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {/* A new sort starts from the top again. */}
          <ScrollRows
            key={`${sort.key} ${sort.dir}`}
            columns={columns.length}
            rows={rows.map((row) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td key={column.key} className={column.right ? "text-right tabular-nums" : ""}>{cell(row, column)}</td>
                ))}
              </tr>
            ))}
          />
        </tbody>
      </table>
    </div>
  );
}

function cell<T extends Row>(row: T, column: LeadColumn<T>): ReactNode {
  const text = column.text(row);
  if (!text) return <span className="text-muted">—</span>;
  if (column.key === "name") {
    return "href" in row ? <Link href={row.href} className="font-medium text-heading hover:underline">{text}</Link> : <span className="font-medium text-heading">{text}</span>;
  }
  if (column.key === "website") {
    const href = webLink(row.website);
    return href ? <a href={href} target="_blank" rel="noopener noreferrer" className="block max-w-[14rem] truncate text-link hover:underline" title={href}>{text}</a> : null;
  }
  if (column.key === "phone") return <a href={`tel:${text.replace(/[^\d+]/g, "")}`} className="whitespace-nowrap hover:underline">{text}</a>;
  if (column.key === "customer" && row.customer?.href) return <Link href={row.customer.href} className="block min-w-[10rem] hover:underline">{text}</Link>;
  if (column.key === "maybe" && "maybe" in row && row.maybe?.href) return <Link href={row.maybe.href} className="font-medium text-heading hover:underline">{text}</Link>;
  if (column.key === "license") return <span className="block min-w-[13rem]">{text}</span>;
  if (column.key === "address" || column.key === "customer") return <span className="block min-w-[10rem]">{text}</span>;
  if (column.right || column.key === "lastOrder") return <span className="whitespace-nowrap">{text}</span>;
  return text;
}
