"use client";

import { useState } from "react";
import { SlideToggle } from "@/components/slide-toggle";
import type { ReorderRow } from "@/lib/sources/cohort-retention";

export function RetentionReorderTable({
  years,
  defaultYear,
}: {
  years: { year: number; rows: ReorderRow[] }[];
  defaultYear: number;
}) {
  const [year, setYear] = useState(String(defaultYear));
  const selected = years.find((row) => String(row.year) === year) ?? years[0];
  const rows = selected?.rows ?? [];
  const industries = rows.filter((row) => row.kind === "industry");
  const channels = rows.filter((row) => row.kind === "channel");
  const empty = rows.every((row) => row.accounts === 0);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-[0.12em] text-muted">Second order</p>
          <p className="text-sm text-heading">First orders in {selected?.year ?? defaultYear}</p>
        </div>
        <SlideToggle
          label="First order year"
          size="compact"
          value={year}
          options={years.map((row) => ({ id: String(row.year), label: String(row.year) }))}
          onChange={setYear}
        />
      </div>
      <p className="mb-4 text-sm text-muted">
        Share of new accounts with a second paid order by each checkpoint. Each row uses the accounts old enough for
        its furthest filled day, so a later day cannot come out lower. A reorder on day 45 counts at 60 days and every
        checkpoint after. This ignores the period filter.
      </p>
      {empty ? <p className="mb-3 text-sm text-muted">No first orders in this year.</p> : null}
      <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Industry type</p>
      <ReorderTable rows={industries} column="Industry type" />
      <p className="mb-2 mt-6 text-xs font-medium uppercase tracking-[0.12em] text-muted">Channel</p>
      <ReorderTable rows={channels} column="Channel" />
    </div>
  );
}

function ReorderTable({ rows, column }: { rows: ReorderRow[]; column: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">No rows in this view.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="sales-table w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr>
            <th className="pb-2">{column}</th>
            <th className="pb-2 text-right">Accounts</th>
            <th className="pb-2 text-right">30 days</th>
            <th className="pb-2 text-right">60 days</th>
            <th className="pb-2 text-right">120 days</th>
            <th className="pb-2 text-right">180 days</th>
            <th className="pb-2 text-right">240 days</th>
            <th className="pb-2 text-right">360 days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.group}`}>
              <td className="py-3 font-medium">{row.group}</td>
              <td className="py-3 text-right tabular-nums">{row.accounts.toLocaleString()}</td>
              {row.rates.map((rate) => (
                <td key={rate.days} className="py-3 text-right tabular-nums">
                  {rate.rate == null ? "—" : `${Math.round(rate.rate * 100)}%`}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
