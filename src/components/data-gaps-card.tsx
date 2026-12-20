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
    <section className="ark-surface mb-4 border border-line/80 px-4 py-3" aria-label="Needs attention">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-base text-heading">Needs attention</h2>
        {alwaysOpen ? null : (
          <button
            type="button"
            className="rounded-[10px] px-2 py-1 text-sm text-muted outline-none hover:text-heading focus-visible:ring-2 focus-visible:ring-lime"
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            {collapsed ? "Expand" : "Collapse"}
          </button>
        )}
      </div>
      {collapsed ? null : rows.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-heading">
          <CheckIcon />
          All data checks passing
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line/70">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 py-2.5">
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
                className="rounded-[10px] border border-line px-2.5 py-1 text-sm font-medium text-heading outline-none hover:border-heading/30 focus-visible:ring-2 focus-visible:ring-lime"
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
          <p className="border-t border-line/70 pt-2 text-xs text-muted">
            <Link href="/admin/data-issues" className="font-medium text-heading underline decoration-line underline-offset-2">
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
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-warm" aria-hidden>
      <path
        fill="currentColor"
        d="M10 2.2 18.4 17H1.6L10 2.2Zm0 5.1c-.5 0-.8.3-.8.8v3.4c0 .5.3.8.8.8s.8-.3.8-.8V8.1c0-.5-.3-.8-.8-.8Zm0 7.3a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-up" aria-hidden>
      <path fill="currentColor" d="M7.6 13.4 4.2 10l-1.2 1.2 4.6 4.6 9.4-9.4L15.8 5.2z" />
    </svg>
  );
}
