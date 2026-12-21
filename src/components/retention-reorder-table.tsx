"use client";

import { useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { SalesInset, SalesSection } from "@/components/sales-section";
import { SlideToggle } from "@/components/slide-toggle";
import { TableCsv } from "@/components/table-csv";
import { REORDER_CHECKPOINTS, type ReorderRow } from "@/lib/sources/cohort-retention";

const RETENTION_TIP =
  "Of new locations whose first paid order landed in the selected year, the share that place a second paid order within 30, 60, 90, 180, 240, or 360 days. Each row uses accounts old enough for its furthest filled checkpoint so a later day cannot come out lower.";

export function RetentionReorderTable({
  years,
  defaultYear,
  contentChrome = "",
}: {
  years: { year: number; rows: ReorderRow[] }[];
  defaultYear: number;
  contentChrome?: string;
}) {
  const [year, setYear] = useState(String(defaultYear));
  const selected = years.find((row) => String(row.year) === year) ?? years[0];
  const rows = selected?.rows ?? [];
  const industries = rows.filter((row) => row.kind === "industry");
  const channels = rows.filter((row) => row.kind === "channel");
  const empty = rows.every((row) => row.accounts === 0);
  return (
    <>
      <SalesInset className="sales-list-box mt-4" contentChrome={contentChrome}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg text-heading">Retention data</h3>
              <InfoTip text={RETENTION_TIP} title="How this is counted" ariaLabel="How retention data is counted" />
              <TableCsv title={`Retention by industry type, first orders in ${selected?.year ?? defaultYear}`} />
            </div>
            <p className="mt-1 text-sm font-medium text-heading">First orders in {selected?.year ?? defaultYear}</p>
          </div>
          <SlideToggle
            label="First order year"
            size="large"
            className="sales-box-toggle"
            value={year}
            options={years.map((row) => ({ id: String(row.year), label: String(row.year) }))}
            onChange={setYear}
          />
        </div>
        {empty ? <p className="mb-3 text-sm text-muted">No first orders in this year.</p> : null}
        <p className="mb-2 text-sm font-semibold text-heading">Industry type</p>
        <ReorderTable rows={industries} column="Industry type" />
      </SalesInset>

      <div className="mt-4">
        <SalesSection title="Channel retention">
          <SalesInset className="sales-list-box" contentChrome={contentChrome}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-heading">First orders in {selected?.year ?? defaultYear}</p>
              <span className="flex items-center gap-2">
                <TableCsv title={`Channel retention, first orders in ${selected?.year ?? defaultYear}`} />
                <InfoTip text={RETENTION_TIP} title="How this is counted" ariaLabel="How channel retention is counted" />
              </span>
            </div>
            <ReorderTable rows={channels} column="Channel" />
          </SalesInset>
        </SalesSection>
      </div>
    </>
  );
}

function ReorderTable({ rows, column }: { rows: ReorderRow[]; column: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">No rows in this view.</p>;
  return (
    <div className="sales-list-bleed overflow-x-auto">
      <table className="sales-table sales-table-strong w-full min-w-[760px] text-center text-sm">
        <thead>
          <tr>
            <th className="pb-2">{column}</th>
            <th className="pb-2 text-center">Accounts</th>
            {REORDER_CHECKPOINTS.map((days) => (
              <th key={days} className="pb-2 text-center">
                {days} days
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.group}`}>
              <td className="py-3 font-medium">{row.group}</td>
              <td className="py-3 text-center tabular-nums">{row.accounts.toLocaleString()}</td>
              {row.rates.map((rate) => (
                <td key={rate.days} className="py-3 text-center tabular-nums">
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
