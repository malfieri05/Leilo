"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { compareLabel } from "@/components/sales-overview-view";
import { SalesFilters } from "@/components/sales-filters";
import { headerPeriodLabel, isQuarterKey, parseSalesQuery, type SalesQuery } from "@/lib/sources/sales-overview-model";

/**
 * The global Region and Period bar for the directory pages. Changing either one stays on the
 * page, keeps every other filter, and goes back to page 1.
 */
export function DirectoryChrome({
  showPeriod = true,
  title,
  extra,
}: {
  showPeriod?: boolean;
  /** The record's name on a detail page. */
  title?: string;
  /** Other page controls, shown before Region. */
  extra?: ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const input: Record<string, string> = {};
  search.forEach((value, key) => {
    input[key] = value;
  });
  const parsed = parseSalesQuery({ ...input, channel: "all" });

  function build(patch: Partial<SalesQuery>) {
    const next: SalesQuery = { ...parsed.query, ...patch };
    const params = new URLSearchParams(typeof window === "undefined" ? search.toString() : window.location.search);
    for (const key of ["region", "range", "from", "to", "year", "page"]) params.delete(key);
    if (next.region !== "nationwide") params.set("region", next.region);
    if (next.range !== "ytd") params.set("range", next.range);
    if (next.range === "custom" && next.from && next.to) {
      params.set("from", next.from);
      params.set("to", next.to);
    }
    if (isQuarterKey(next.range) && next.year) params.set("year", String(next.year));
    const text = params.toString();
    return text ? `${pathname}?${text}` : pathname;
  }

  return (
    <SalesFilters
      query={parsed.query}
      periodLabel={headerPeriodLabel(parsed.period)}
      compareLabel={compareLabel(parsed.period)}
      hrefBuilder={build}
      showPeriod={showPeriod}
      title={title}
      extra={extra}
    />
  );
}
