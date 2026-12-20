"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSalesMetric } from "@/components/sales-metric-scope";
import { DATA_GAP_CHECKS, type DataGapCounts } from "@/lib/data-gaps";
import { formatMoney } from "@/lib/format/money";

const COLLAPSE_EVENT = "ark-data-gaps-collapse";

function subscribeCollapsed(onChange: () => void) {
  window.addEventListener(COLLAPSE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readCollapsed(storageKey: string) {
  try {
    return window.localStorage.getItem(storageKey) === "collapsed";
  } catch {
    return false;
  }
}

export function DataGapsCard({
  counts,
  userKey,
  extra,
  alwaysOpen = false,
}: {
  counts: DataGapCounts;
  userKey: string;
  /** Full page mode: no Collapse button, and the card is always open. */
  alwaysOpen?: boolean;
  /** More rows rendered on the server, shown under the checks when the card is open. */
  extra?: ReactNode;
}) {
  const sales = useSalesMetric();
  const storageKey = `ark-data-gaps:${userKey || "anon"}`;
  const storedCollapsed = useSyncExternalStore(
    subscribeCollapsed,
    () => readCollapsed(storageKey),
    () => false,
  );
  const collapsed = alwaysOpen ? false : storedCollapsed;

  function toggle() {
    try {
      window.localStorage.setItem(storageKey, collapsed ? "open" : "collapsed");
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  }

  const rows = DATA_GAP_CHECKS.map((check) => {
    if (check.metric === "missing-industry") {
      return { ...check, count: counts.needsType, detail: counts.needsType.toLocaleString() };
    }
    return {
      ...check,
      count: counts.unclassifiedOrders,
      detail: `${counts.unclassifiedOrders.toLocaleString()} · ${formatMoney(counts.unclassifiedRevenue)}`,
    };
  }).filter((row) => row.count > 0);

  return (
    <section className="ark-surface mb-4 p-6" aria-label="Needs attention">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[1.625rem] leading-[1.15] text-heading">Needs attention</h2>
        {alwaysOpen ? null : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            {collapsed ? "Expand" : "Collapse"}
          </button>
        )}
      </div>
      {collapsed ? null : rows.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-heading">
          <CheckIcon />
          All data checks passing
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
              <WarningIcon />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-heading">
                  {row.title}{" "}
                  <span className="font-semibold tabular-nums">{row.detail}</span>
                </p>
                <p className="text-xs text-muted">{row.explanation}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  sales?.openMetric({
                    metric: row.metric,
                    title: row.title,
                    tileValue: row.count,
                    tileKind: "count",
                  })
                }
              >
                Fix these
              </button>
            </li>
          ))}
        </ul>
      )}
      {collapsed ? null : (
        <>
          {extra}
          <p className="border-t border-line pt-3 text-xs text-muted">
            <Link href="/admin/data-issues" className="name-link">
              See all data issues
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

function WarningIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0 text-warm" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3 18 16.5H2L10 3ZM10 8.5v3.5M10 14.2v.01" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0 text-up" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7.25" />
      <path d="m6.8 10.2 2.2 2.2 4.2-4.4" />
    </svg>
  );
}
