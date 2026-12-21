"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { NavIcon } from "@/components/nav-icon";
import { SlideToggle } from "@/components/slide-toggle";
import {
  channelDescriptions,
  channelTitles,
  fillInventoryHrefLive,
  salesHref,
  salesHrefLive,
} from "@/lib/sales-channel";
import { channelAccent, channelToggleSelectedText, salesOverviewMarkClass } from "@/lib/sales-channel-theme";
import {
  channelKeys,
  rangeKeys,
  regionKeys,
  type ChannelKey,
  type RangeKey,
  type RegionKey,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

const channelLabels: Record<ChannelKey, string> = {
  all: "All",
  direct: "Direct",
  kehe: "KEHE",
  dsd: "DSD",
  unfi: "UNFI",
};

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
  showChannelFilter = false,
  showMethodToggle = false,
  pathMode = "sales",
  hrefBuilder,
  showPeriod = true,
}: {
  query: SalesQuery;
  periodLabel: string;
  compareLabel: string | null;
  /** When set, mounts the channel heading and accent used on Sales pages. */
  showChannelFilter?: boolean;
  /** In-page method switch. Sales channels live in the sidebar instead. */
  showMethodToggle?: boolean;
  /** Stay on Fill Rate / Inventory when changing period or region. */
  pathMode?: "sales" | "fill-inventory";
  /** Pages that are not Sales pages (the Accounts directory) build their own links so Region and Period stay on the page. */
  hrefBuilder?: (patch: Partial<SalesQuery>) => string;
  /** False on pages that always look at today, where a period would change nothing. */
  showPeriod?: boolean;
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
    <div className="sticky top-[4.75rem] z-40 mb-5 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-canvas">
      <div
        className={`ark-surface ark-surface-flat w-full px-5 py-4 sm:px-6 ${showChannelFilter ? accent.chromePanel : ""}`}
      >
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex min-w-0 items-center gap-x-3">
            <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-x-3 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {showChannelFilter ? (
                <div className="sales-filter-title flex shrink-0 items-stretch gap-3.5 self-stretch">
                  <div className="inline-flex items-center gap-2.5">
                    {query.channel === "direct" ? (
                      <DirectLogo className="h-10 w-10" />
                    ) : query.channel === "kehe" ? (
                      <KeheLogo className="h-10 w-10" />
                    ) : query.channel === "dsd" ? (
                      <DsdLogo className="h-10" />
                    ) : query.channel === "unfi" ? (
                      <UnfiLogo className="h-10 w-10" />
                    ) : query.channel === "all" ? (
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${salesOverviewMarkClass}`}
                        aria-hidden
                      >
                        <NavIcon id="sales" className="h-5 w-5" />
                      </span>
                    ) : (
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base ${accent.chip}`}
                        aria-hidden
                      >
                        {accent.symbol}
                      </span>
                    )}
                    <h2
                      id="sales-channel-heading"
                      className="whitespace-nowrap font-display text-xl font-semibold tracking-tight text-heading sm:text-2xl"
                    >
                      {channelTitles[query.channel]}
                    </h2>
                    <InfoTip text={channelDescriptions[query.channel]} title="How this is counted" />
                  </div>
                  <span className="-my-3 w-px shrink-0 self-stretch bg-heading/45" aria-hidden />
                </div>
              ) : null}

              {showChannelFilter && showMethodToggle ? (
                <FilterStrip label="Method">
                  <SlideToggle
                    size="raised"
                    label="Ordering method"
                    value={query.channel}
                    options={channelKeys.map((channel) => ({ id: channel, label: channelLabels[channel] }))}
                    selectedTextById={Object.fromEntries(
                      channelKeys.map((channel) => [channel, channelToggleSelectedText(channel)]),
                    ) as Partial<Record<ChannelKey, string>>}
                    thumbRingClass={accent.toggleThumbRing}
                    onIntent={(channel) => intent({ channel, partner: channel === "dsd" ? query.partner : null })}
                    onChange={(channel) => {
                      const patch: Partial<SalesQuery> = { channel };
                      if (channel !== "dsd") patch.partner = null;
                      go(patch);
                    }}
                  />
                </FilterStrip>
              ) : null}

              <FilterStrip label="Region">
                <SlideToggle
                  size="raised"
                  label="Region"
                  value={query.region}
                  selectedTextClass={accent.toggleSelected}
                  thumbRingClass={accent.toggleThumbRing}
                  options={regionKeys.map((region) => ({
                    id: region,
                    label: regionLabels[region],
                  }))}
                  onIntent={(region) => intent({ region })}
                  onChange={(region) => go({ region })}
                />
              </FilterStrip>

              {showPeriod ? (
              <>
              <span className="mx-1 hidden h-6 w-px shrink-0 bg-heading/25 sm:block" aria-hidden />

              <FilterStrip label="Period">
                <SlideToggle
                  size="raised"
                  label="Period"
                  value={periodToggleValue}
                  selectedTextClass={accent.toggleSelected}
                  thumbRingClass={accent.toggleThumbRing}
                  options={rangeKeys.map((range) => ({
                    id: range,
                    label: rangeLabels[range],
                  }))}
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
              </FilterStrip>
              </>
              ) : null}
            </div>
            {showPeriod ? (
            <div className="flex shrink-0 items-center">
              <InfoTip
                title={compareLabel ? periodLabel : undefined}
                text={compareLabel ? `Same dates last year: ${compareLabel}.` : periodLabel}
                ariaLabel="Reporting period"
                placement="below-end"
              />
            </div>
            ) : null}
          </div>

          {showPeriod && customOpen ? (
            <form
              className="flex flex-wrap items-center gap-2 rounded-[14px] bg-cream px-3 py-2"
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
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FilterStrip({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex shrink-0 flex-nowrap items-center gap-x-2 ${className}`}>
      <span className="shrink-0 text-[0.75rem] font-medium italic text-muted">{label}</span>
      <div className="flex flex-nowrap items-center gap-1.5">{children}</div>
    </div>
  );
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
