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
import { channelDescriptions, channelTitles, salesHref, salesHrefLive } from "@/lib/sales-channel";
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
}: {
  query: SalesQuery;
  periodLabel: string;
  compareLabel: string | null;
  /** When set, mounts the channel heading and accent used on Sales pages. */
  showChannelFilter?: boolean;
  /** In-page method switch. Sales channels live in the sidebar instead. */
  showMethodToggle?: boolean;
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

  useEffect(() => {
    for (const region of regionKeys) {
      router.prefetch(hrefFor({ region }));
    }
    for (const range of rangeKeys) {
      if (range === "custom") continue;
      router.prefetch(hrefFor({ range, from: null, to: null }));
    }
  }, [query, router]);

  function hrefFor(patch: Partial<SalesQuery>) {
    return salesHrefLive(query, patch);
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
  const periodDetail = compareLabel ? `${periodLabel} compared to ${compareLabel}` : periodLabel;

  return (
    <div className="sticky top-16 z-40 mb-5">
      <div
        className={`ark-surface ark-surface-flat rounded-2xl px-3.5 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] sm:px-4 ${
          showChannelFilter ? accent.chromePanel : "border border-line/90"
        }`}
      >
        <div className="flex items-center gap-x-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2.5">
          {showChannelFilter ? (
            <div className="flex shrink-0 items-stretch gap-3 self-stretch">
              <div className="inline-flex items-center gap-2">
                {query.channel === "direct" ? (
                  <DirectLogo className="h-8 w-8" />
                ) : query.channel === "kehe" ? (
                  <KeheLogo className="h-8 w-8" />
                ) : query.channel === "dsd" ? (
                  <DsdLogo className="h-8" />
                ) : query.channel === "unfi" ? (
                  <UnfiLogo className="h-8 w-8" />
                ) : query.channel === "all" ? (
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${salesOverviewMarkClass}`}
                    aria-hidden
                  >
                    <NavIcon id="sales" className="h-4 w-4" />
                  </span>
                ) : (
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm ${accent.chip}`}
                    aria-hidden
                  >
                    {accent.symbol}
                  </span>
                )}
                <h2
                  id="sales-channel-heading"
                  className="whitespace-nowrap font-display text-lg font-semibold tracking-tight text-heading"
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
                size="comfortable"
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
              size="comfortable"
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

          <FilterStrip label="Period">
            <SlideToggle
              size="comfortable"
              label="Period"
              value={periodValue}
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
            {customOpen ? (
              <form
                className="flex flex-nowrap items-center gap-2 rounded-lg border border-line/80 bg-cream/40 px-2.5 py-1.5"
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
          <p
            className="max-w-[min(24rem,45%)] shrink-0 truncate text-right text-xs leading-snug text-muted"
            title={periodDetail}
          >
            {periodDetail}
          </p>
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
    <div className={`flex max-w-full shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2 overflow-x-auto ${className}`}>
      <span className="shrink-0 text-xs font-medium italic text-muted">{label}</span>
      <div className="flex max-w-full flex-wrap items-center gap-1.5">{children}</div>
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