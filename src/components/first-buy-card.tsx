"use client";

import type { CohortWindowStats } from "@/lib/sources/cohort-retention";
import { resolveSalesContentBorder, useSalesContentChrome } from "@/components/sales-channel-context";
import { formatSpan } from "@/lib/sources/sales-overview-model";

export function FirstBuyCard({ window, title }: { window: CohortWindowStats; title: string }) {
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/85");
  return (
    <div className={`ark-surface ark-surface-flat rounded-xl p-4 sm:p-5 ${borderClass}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3">
        <h4 className="font-display text-base text-heading">{title}</h4>
        <p className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">
          {formatSpan(window.from, window.to)}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">First purchase</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">{count(window.cohortSize)}</p>
        </div>
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">Second order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">
            {rate(window.secondOrMore, window.cohortSize)}
          </p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.secondOrMore, window.cohortSize, "ordered again")}</p>
        </div>
        <div className="rounded-lg bg-cream/30 px-3 py-2.5">
          <p className="text-xs font-medium text-muted">Third order or more</p>
          <p className="mt-1 font-display text-2xl tabular-nums text-heading">
            {rate(window.thirdOrMore, window.cohortSize)}
          </p>
          <p className="mt-1 text-xs text-muted">{rateDelta(window.thirdOrMore, window.cohortSize, "reached a third order")}</p>
        </div>
      </div>
    </div>
  );
}

function count(value: number) {
  return value.toLocaleString();
}

function rate(part: number, whole: number) {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

function rateDelta(part: number, whole: number, suffix: string) {
  if (whole <= 0) return "—";
  return `${part.toLocaleString()} of ${whole.toLocaleString()} ${suffix}`;
}