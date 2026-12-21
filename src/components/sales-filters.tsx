"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";
import { fillInventoryHrefLive, salesHref, salesHrefLive } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import {
  rangeKeys,
  regionKeys,
  type RangeKey,
  type RegionKey,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

const regionLabels: Record<RegionKey, string> = {
  nationwide: "Nationwide",
  california: "California",
  southeast: "Southeast",
};

const rangeLabels: Record<RangeKey, string> = {
  mtd: "MTD",
  ytd: "YTD",
  custom: "Custom",
  all: "All time",
};

export function SalesFilters({
  query,
  periodLabel,
  compareLabel,
  pathMode = "sales",
  hrefBuilder,
  showPeriod = true,
  title,
  extra,
}: {
  query: SalesQuery;
  periodLabel: string;
  compareLabel: string | null;
  /** Stay on Stock Status / Fill Rates when changing period or region. */
  pathMode?: "sales" | "fill-inventory";
  /** Pages that are not Sales pages (the Accounts directory) build their own links so Region and Period stay on the page. */
  hrefBuilder?: (patch: Partial<SalesQuery>) => string;
  /** False on pages that always look at today, where a period would change nothing. */
  showPeriod?: boolean;
  /** Overrides the page title, for one account, location or distributor. */
  title?: string;
  /** Other page controls, shown before Region. */
  extra?: ReactNode;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [customOpen, setCustomOpen] = useState(query.range === "custom");
  const [from, setFrom] = useState(query.from ?? "");
  const [to, setTo] = useState(query.to ?? "");

  useEffect(() => {
    setFrom(query.from ?? "");
    setTo(query.to ?? "");
    setCustomOpen(query.range === "custom");
  }, [query.from, query.range, query.to]);

  function hrefFor(patch: Partial<SalesQuery>) {
    if (hrefBuilder) return hrefBuilder(patch);
    return pathMode === "fill-inventory" ? fillInventoryHrefLive(query, patch) : salesHrefLive(query, patch);
  }

  function go(patch: Partial<SalesQuery>) {
    const href = hrefFor(patch);
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  }

  function intent(patch: Partial<SalesQuery>) {
    router.prefetch(hrefFor(patch));
  }

  const accent = channelAccent(query.channel);
  const periodToggleValue: RangeKey = customOpen
    ? "custom"
    : query.range === "mtd" || query.range === "all" || query.range === "custom"
      ? query.range
      : "ytd";

  return (
    <PageHead
      title={title}
      below={
        showPeriod && customOpen ? (
          <form
            className="mt-2 flex flex-wrap items-center gap-2 rounded-[14px] bg-cream px-3 py-2 md:ml-auto md:w-fit"
            onSubmit={(event) => {
              event.preventDefault();
              if (from && to) go({ range: "custom", from, to });
            }}
          >
            <span className="shrink-0 text-xs font-medium italic text-muted">Custom range</span>
            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              required
              className="field w-auto min-w-[9.5rem]"
            />
            <span className="text-xs text-muted">to</span>
            <input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              required
              className="field w-auto min-w-[9.5rem]"
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Apply
            </button>
          </form>
        ) : null
      }
    >
      {extra ? (
        <>
          {extra}
          <Divider />
        </>
      ) : null}
      <SlideToggle
        className="shrink-0 !max-w-none"
        label="Region"
        value={query.region}
        selectedTextClass={accent.toggleSelected}
        thumbRingClass={accent.toggleThumbRing}
        options={regionKeys.map((region) => ({ id: region, label: regionLabels[region] }))}
        onIntent={(region) => intent({ region })}
        onChange={(region) => go({ region })}
      />
      {showPeriod ? (
        <>
          <Divider />
          <SlideToggle
            className="shrink-0 !max-w-none"
            label="Period"
            value={periodToggleValue}
            selectedTextClass={accent.toggleSelected}
            thumbRingClass={accent.toggleThumbRing}
            options={rangeKeys.map((range) => ({ id: range, label: rangeLabels[range] }))}
            onIntent={(range) => {
              if (range === "custom") return;
              intent({ range, from: null, to: null });
            }}
            onChange={(range) => {
              if (range === "custom") {
                setCustomOpen(true);
                return;
              }
              setCustomOpen(false);
              go({ range, from: null, to: null });
            }}
          />
          <InfoTip
            title={compareLabel ? periodLabel : undefined}
            text={compareLabel ? `Same dates last year: ${compareLabel}.` : periodLabel}
            ariaLabel="Reporting period"
            placement="below-end"
          />
        </>
      ) : null}
    </PageHead>
  );
}

function Divider() {
  return <span className="h-5 w-px shrink-0 bg-heading/20" aria-hidden />;
}

export function SalesLink({
  query,
  patch,
  hash = "",
  className,
  children,
  ariaCurrent,
}: {
  query: SalesQuery;
  patch?: Partial<SalesQuery>;
  hash?: string;
  className?: string;
  children: ReactNode;
  ariaCurrent?: "true";
}) {
  const router = useRouter();
  const href = `${salesHref(query, patch)}${hash}`;
  return (
    <Link
      href={href}
      className={className}
      aria-current={ariaCurrent}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        router.push(`${salesHrefLive(query, patch)}${hash}`);
      }}
    >
      {children}
    </Link>
  );
}
