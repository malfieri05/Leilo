"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { loadAccountRecordsAction, type AccountRecordsRequest } from "@/app/(dashboard)/account-records-action";
import { InfoTip } from "@/components/info-tip";
import { RecordDrawer } from "@/components/record-drawer";
import type { DrawerResult, LocationRecord, SkuRecord } from "@/lib/metric-records-model";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

export type OpenRecords = {
  set: "locations" | "skus" | AccountRecordsRequest["set"];
  title: string;
  /** Line under the drawer title, usually the tile's own figure. */
  summary: string;
  /** Chip naming the dates the list covers. */
  period: string;
};

/** Tips on tiles open under the tile at the tile's width, so the last tile in a row does not make the page scroll sideways. */
const TILE_TIP =
  "inline-flex [&>span]:static [&_button]:relative [&_button]:z-20 [&_[role=tooltip]]:left-0 [&_[role=tooltip]]:top-full [&_[role=tooltip]]:w-full";

const RecordsContext = createContext<((input: OpenRecords) => void) | null>(null);

/**
 * Drill-down drawer for the account page. Locations and SKUs are already on the page, so those lists open without
 * another query. Order lists load when opened.
 */
export function AccountRecordsProvider({
  accountId,
  region,
  query,
  revenueHeader,
  locations,
  skus,
  children,
}: {
  accountId: string;
  region: RegionKey;
  query: AccountRecordsRequest["query"];
  revenueHeader: string;
  locations: LocationRecord[];
  skus: SkuRecord[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState<OpenRecords | null>(null);

  async function load(set: OpenRecords["set"]): Promise<DrawerResult> {
    if (set === "locations") return { ok: true, kind: "location", rows: locations };
    if (set === "skus") return { ok: true, kind: "sku", rows: skus };
    return loadAccountRecordsAction({ accountId, set, query });
  }

  return (
    <RecordsContext.Provider value={setOpen}>
      {children}
      {open ? (
        <RecordDrawer
          key={`${open.set}|${open.title}`}
          load={() => load(open.set)}
          title={open.title}
          summary={open.summary}
          region={region}
          periodLabel={open.period}
          channel="all"
          revenueHeader={revenueHeader}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </RecordsContext.Provider>
  );
}

/** A number tile that opens the records behind it. */
export function RecordTile({
  label,
  value,
  detail,
  info,
  records,
}: {
  label: string;
  value: string;
  detail?: string;
  info?: string;
  records: OpenRecords;
}) {
  const open = useContext(RecordsContext);
  return (
    <div className="tile tile-link relative focus-within:z-30 hover:z-30">
      {/* The button covers the tile. InfoTip sits above it, because a button cannot hold another button. */}
      <button
        type="button"
        onClick={() => open?.(records)}
        aria-label={`${label}: ${value}. Show the records`}
        className="absolute inset-0 z-10 cursor-pointer rounded-[14px]"
      />
      <p className="tile-label flex items-center gap-1.5">
        {label}
        {info ? (
          <span className={TILE_TIP}>
            <InfoTip text={info} ariaLabel={`How ${label} is counted`} />
          </span>
        ) : null}
      </p>
      <p className="tile-value mt-1.5">{value}</p>
      {detail ? <p className="mt-0.5 text-xs text-muted">{detail}</p> : null}
    </div>
  );
}

export function RecordsButton({ records, children }: { records: OpenRecords; children: ReactNode }) {
  const open = useContext(RecordsContext);
  return (
    <button type="button" onClick={() => open?.(records)} className="text-sm font-medium text-heading underline">
      {children}
    </button>
  );
}
