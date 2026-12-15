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
  segmentLabel,
  type ChannelKey,
  type RangeKey,
  type RegionKey,
  type SalesQuery,
  type SegmentKey,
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
  mtd: "Month to date",
  ytd: "Year to date",
  "ytd-vs": "Vs last year",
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

  const periodValue: RangeKey = customOpen ? "custom" : query.range;
  const accent = channelAccent(query.channel);

  return (
    <div className="sticky top-[4.75rem] z-40 mb-5 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-canvas md:[container-type:inline-size]">
      {/* 100cqi is a length, so zoom scales the bar to 115% of the column and keeps its shape. */}
      <div
        className={`ark-surface ark-surface-flat max-md:relative rounded-[1.2rem] px-[1.05rem] py-[0.9rem] shadow-[0_6px_24px_rgba(15,23,42,0.06)] sm:px-[1.2rem] md:[width:100cqi] md:[zoom:1.15] md:[margin-left:calc(100cqi_*_-0.075_/_1.15)] ${
          showChannelFilter ? accent.chromePanel : "border border-line/90"
        }`}
      >
        <div className="flex min-w-0 items-center gap-x-3 overflow-x-clip max-md:flex-col max-md:items-stretch max-md:gap-y-3 max-md:overflow-visible">
          <div className="flex min-w-0 items-center gap-x-3 max-md:w-full max-md:flex-col max-md:items-stretch max-md:gap-y-3">
          {showChannelFilter ? (
            <div className="flex shrink-0 items-stretch gap-[0.9rem] self-stretch max-md:pr-8">
              <div className="inline-flex items-center gap-[0.6rem]">
                {query.channel === "direct" ? (
                  <DirectLogo className="h-[2.4rem] w-[2.4rem]" />
                ) : query.channel === "kehe" ? (
                  <KeheLogo className="h-[2.4rem] w-[2.4rem]" />
                ) : query.channel === "dsd" ? (
                  <DsdLogo className="h-[2.4rem]" />
                ) : query.channel === "unfi" ? (
                  <UnfiLogo className="h-[2.4rem] w-[2.4rem]" />
                ) : query.channel === "all" ? (
                  <span
                    className={`flex h-[2.4rem] w-[2.4rem] shrink-0 items-center justify-center rounded-[0.6rem] ${salesOverviewMarkClass}`}
                    aria-hidden
                  >
                    <NavIcon id="sales" className="h-[1.2rem] w-[1.2rem]" />
                  </span>
                ) : (
                  <span
                    className={`flex h-[2.4rem] w-[2.4rem] shrink-0 items-center justify-center rounded-[0.6rem] text-[1.05rem] ${accent.chip}`}
                    aria-hidden
                  >
                    {accent.symbol}
                  </span>
                )}
                <h2
                  id="sales-channel-heading"
                  className="whitespace-nowrap font-display text-[1.35rem] font-semibold tracking-tight text-heading"
                >
                  {channelTitles[query.channel]}
                </h2>
                <InfoTip text={channelDescriptions[query.channel]} title="How this is counted" />
              </div>
              <span className="-my-[0.9rem] w-px shrink-0 self-stretch bg-heading/45 max-md:hidden" aria-hidden />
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
                className="max-md:w-max max-md:max-w-none!"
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
              className="max-md:w-max max-md:max-w-none!"
              options={regionKeys.map((region) => ({
                id: region,
                label: regionLabels[region],
              }))}
              onIntent={(region) => intent({ region })}
              onChange={(region) => go({ region })}
            />
          </FilterStrip>

          <FilterStrip label="Period">
            <SlideToggle
              size="raised"
              label="Period"
              value={periodValue}
              selectedTextClass={accent.toggleSelected}
              thumbRingClass={accent.toggleThumbRing}
              className="max-md:w-max max-md:max-w-none!"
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
            {customOpen ? (
              <form
                className="flex flex-nowrap items-center gap-2 rounded-lg border border-line/80 bg-cream/40 px-2.5 py-1.5 max-md:flex-wrap"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (from && to) go({ range: "custom", from, to });
                }}
              >
                <input
                  type="date"
                  aria-label="From date"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  required
                  className="rounded-md border border-line bg-paper px-2.5 py-1 text-sm text-ink"
                />
                <span className="text-xs text-muted">to</span>
                <input
                  type="date"
                  aria-label="To date"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  required
                  className="rounded-md border border-line bg-paper px-2.5 py-1 text-sm text-ink"
                />
                <button
                  type="submit"
                  className="rounded-md bg-heading px-2.5 py-1 text-xs font-semibold text-paper"
                >
                  Apply
                </button>
              </form>
            ) : null}
          </FilterStrip>

          </div>
          <div className="ml-auto flex shrink-0 items-center max-md:absolute max-md:top-3 max-md:right-3 max-md:ml-0">
            <InfoTip
              title={compareLabel ? periodLabel : undefined}
              text={compareLabel ? `Same dates last year: ${compareLabel}.` : periodLabel}
              ariaLabel="Reporting period"
              placement="below-end"
            />
          </div>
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
    <div className={`flex shrink-0 flex-nowrap items-center gap-x-1.5 max-md:w-full max-md:max-w-full max-md:flex-col max-md:items-stretch max-md:gap-y-1 ${className}`}>
      <span className="shrink-0 text-[0.9rem] font-medium italic text-muted">{label}</span>
      <div className="inline-flex min-w-0 flex-nowrap items-center gap-1.5 max-md:max-w-full max-md:overflow-x-auto">{children}</div>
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

export function SegmentControls({
  segment,
  segmentValue,
  options,
  onChange,
}: {
  segment: SegmentKey;
  segmentValue: string;
  options: string[];
  onChange: (next: { segment: SegmentKey; segmentValue: string }) => void;
}) {
  const segments: { id: SegmentKey; label: string }[] = [
    { id: "industry", label: "Industry Type" },
    { id: "customer", label: "Customer Type" },
  ];

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <SlideToggle
        size="comfortable"
        label="Tier segment"
        value={segment}
        options={segments}
        onChange={(next) => onChange({ segment: next, segmentValue: "" })}
      />
      <label className="text-xs text-muted">
        <span className="sr-only">Segment value</span>
        <select
          value={segmentValue}
          onChange={(event) => onChange({ segment, segmentValue: event.target.value })}
          className="rounded-lg border border-line bg-paper px-2.5 py-1 text-sm text-ink"
        >
          <option value="">All</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {segmentLabel(option)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}