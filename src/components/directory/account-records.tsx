"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { restoredView, saveView } from "@/lib/view-restore";
import { loadAccountRecordsAction, type AccountRecordsRequest } from "@/app/(dashboard)/account-records-action";
import {
  loadDistributorRecordsAction,
  type DistributorRecordsRequest,
} from "@/app/(dashboard)/distributor-records-action";
import { InfoTip } from "@/components/info-tip";
import { RecordDrawer } from "@/components/record-drawer";
import type { DrawerResult, LocationRecord, SkuRecord } from "@/lib/metric-records-model";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

export type OpenRecords = {
  set: "locations" | "skus" | AccountRecordsRequest["set"] | DistributorRecordsRequest["set"];
  title: string;
  /** Line under the drawer title, usually the tile's own figure. */
  summary: string;
  /** Chip naming the dates the list covers. */
  period: string;
  /** Names the Revenue column when it differs from the rest of the page. */
  revenueHeader?: string;
};

/** Tips on tiles open under the tile at the tile's width, so the last tile in a row does not make the page scroll sideways. */
const TILE_TIP =
  "inline-flex [&>span]:static [&_button]:relative [&_button]:z-20 [&_[role=tooltip]]:left-0 [&_[role=tooltip]]:top-full [&_[role=tooltip]]:w-full";

type Target = AccountRecordsRequest["target"] | DistributorRecordsRequest["target"];

/**
 * Columns that say nothing on this list, such as the company on a one-store page. SKU lists hide the SKU column:
 * retail SKUs are named after the catalog, so it would repeat the product name.
 */
function hiddenColumns(target: Target, set: OpenRecords["set"]) {
  if (target.level === "location") return set === "skus" ? ["company", "locations", "sku"] : ["company", "locations"];
  if (target.level === "account") return set === "skus" ? ["sku"] : undefined;
  if (set === "skus") return ["locations", "sku"];
  return set === "served-accounts" ? ["state", "skus"] : ["skus"];
}

const RecordsContext = createContext<((input: OpenRecords) => void) | null>(null);

/**
 * Drill-down drawer for the account, location, and distributor pages. Lists already on the page (SKUs, an account's
 * locations) open without another query. The rest load when opened.
 */
export function AccountRecordsProvider({
  target,
  region,
  query,
  revenueHeader,
  locations = [],
  skus,
  children,
}: {
  target: Target;
  region: RegionKey;
  query: AccountRecordsRequest["query"];
  revenueHeader: string;
  /** Account page only. */
  locations?: LocationRecord[];
  skus: SkuRecord[];
  children: ReactNode;
}) {
  // Back from a page opened in the drawer reopens the drawer.
  const [open, setOpen] = useState<OpenRecords | null>(() => restoredView<OpenRecords>("records-drawer"));
  useEffect(() => saveView("records-drawer", open), [open]);

  async function load(set: OpenRecords["set"]): Promise<DrawerResult> {
    if (set === "locations") return { ok: true, kind: "location", rows: locations };
    if (set === "skus") return { ok: true, kind: "sku", rows: skus };
    if (target.level === "distributor") {
      return loadDistributorRecordsAction({ target, set: set as DistributorRecordsRequest["set"], query });
    }
    return loadAccountRecordsAction({ target, set: set as AccountRecordsRequest["set"], query });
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
          revenueHeader={open.revenueHeader ?? revenueHeader}
          nameHeader={open.set === "served-accounts" ? "Account" : undefined}
          hideColumns={hiddenColumns(target, open.set)}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </RecordsContext.Provider>
  );
}

type TileText = { label: string; value: string; detail?: string; info?: string };

/** The cover fills the tile. InfoTip sits above it, because a button or link cannot hold another button. */
const TILE_COVER = "absolute inset-0 z-10 cursor-pointer rounded-[14px]";

/** A number tile that opens the records behind it. */
export function RecordTile({ records, ...text }: TileText & { records: OpenRecords }) {
  const open = useContext(RecordsContext);
  return (
    <TileBody {...text}>
      <button
        type="button"
        onClick={() => open?.(records)}
        aria-label={`${text.label}: ${text.value}. Show the records`}
        className={TILE_COVER}
      />
    </TileBody>
  );
}

/** A number tile whose records are on another page. */
export function LinkTile({ href, ...text }: TileText & { href: string }) {
  return (
    <TileBody {...text}>
      <Link href={href} aria-label={`${text.label}: ${text.value}. Show the records`} className={TILE_COVER} />
    </TileBody>
  );
}

function TileBody({ label, value, detail, info, children }: TileText & { children: ReactNode }) {
  return (
    <div className="tile tile-link relative focus-within:z-30 hover:z-30">
      {children}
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
