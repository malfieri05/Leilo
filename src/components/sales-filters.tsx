"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";
import { fillInventoryHrefLive, salesHref, salesHrefLive } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import {
  isQuarterKey,
  quarterKeys,
  quarterStart,
  quarterYears,
  regionKeys,
  todayIso,
  type QuarterKey,
  type RegionKey,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

const regionLabels: Record<RegionKey, string> = {
  nationwide: "Nationwide",
  california: "California",
  southeast: "Southeast",
};

/** The Period buttons. Quarter and Custom open a second row to pick the quarter or the dates. */
type PeriodChoice = "mtd" | "qtd" | "ytd" | "quarter" | "all" | "custom";

const periodChoices: { id: PeriodChoice; label: string }[] = [
  { id: "mtd", label: "MTD" },
  { id: "qtd", label: "QTD" },
  { id: "ytd", label: "YTD" },
  { id: "quarter", label: "Quarter" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom" },
];

function openRow(query: SalesQuery): "custom" | "quarter" | null {
  if (query.range === "custom") return "custom";
  if (isQuarterKey(query.range)) return "quarter";
  return null;
}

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
  const [open, setOpen] = useState(openRow(query));
  const [from, setFrom] = useState(query.from ?? "");
  const [to, setTo] = useState(query.to ?? "");
  const today = todayIso();
  const [year, setYear] = useState(query.year ?? Number(today.slice(0, 4)));

  // When the period in the URL changes (a click, Back, a bookmark), the controls follow it.
  const urlPeriod = `${query.range}|${query.from}|${query.to}|${query.year}`;
  const [shownPeriod, setShownPeriod] = useState(urlPeriod);
  if (shownPeriod !== urlPeriod) {
    setShownPeriod(urlPeriod);
    setFrom(query.from ?? "");
    setTo(query.to ?? "");
    setOpen(openRow(query));
    if (query.year) setYear(query.year);
  }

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
  const periodToggleValue: PeriodChoice =
    open ?? (query.range === "mtd" || query.range === "qtd" || query.range === "all" ? query.range : "ytd");
  const quarter = isQuarterKey(query.range) ? query.range : null;
  // Only quarters that have started; a later quarter of this year has no days yet.
  const quarterOptions = quarterKeys
    .filter((key) => quarterStart(year, key) <= today)
    .map((key) => ({ id: key, label: key.toUpperCase() }));

  return (
    <PageHead
      title={title}
      below={
        showPeriod && open === "quarter" ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[14px] bg-cream px-3 py-2 md:ml-auto md:w-fit">
            <span className="shrink-0 text-xs font-medium italic text-muted">Quarter</span>
            <select
              aria-label="Quarter year"
              value={year}
              onChange={(event) => {
                const next = Number(event.target.value);
                setYear(next);
                if (quarter) go({ range: quarter, year: next, from: null, to: null });
              }}
              className="field w-auto min-w-[6rem]"
            >
              {quarterYears(today).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <SlideToggle<QuarterKey>
              className="shrink-0 !max-w-none"
              label="Quarter"
              value={quarter ?? ("" as QuarterKey)}
              selectedTextClass={accent.toggleSelected}
              thumbRingClass={accent.toggleThumbRing}
              options={quarterOptions}
              onIntent={(key) => intent({ range: key, year, from: null, to: null })}
              onChange={(key) => go({ range: key, year, from: null, to: null })}
            />
          </div>
        ) : showPeriod && open === "custom" ? (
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
            options={periodChoices}
            onIntent={(choice) => {
              if (choice === "custom" || choice === "quarter") return;
              intent({ range: choice, from: null, to: null, year: null });
            }}
            onChange={(choice) => {
              if (choice === "custom" || choice === "quarter") {
                setOpen(choice);
                return;
              }
              setOpen(null);
              go({ range: choice, from: null, to: null, year: null });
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
