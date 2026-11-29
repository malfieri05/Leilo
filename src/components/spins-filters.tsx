"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { SlideToggle } from "@/components/slide-toggle";
import {
  reportLabel,
  resolveSpinsDumpId,
  SPINS_PERIOD_WEEKS,
  SPINS_REPORT_KINDS,
  SPINS_SCOPES,
  spinsQueryString,
  type SpinsDumpOption,
  type SpinsPeriodWeeks,
  type SpinsQuery,
  type SpinsReportKind,
  type SpinsScope,
} from "@/lib/sources/spins-model";

const scopeLabels: Record<SpinsScope, string> = {
  competitors: "Competitors",
  all: "All brands",
};

type WeeksKey = `${SpinsPeriodWeeks}`;

const weeksOptions = SPINS_PERIOD_WEEKS.map((weeks) => ({
  id: String(weeks) as WeeksKey,
  label: `${weeks} weeks`,
}));

export function SpinsFilters({ query, dumps }: { query: SpinsQuery; dumps: SpinsDumpOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const latestDumpId = dumps[0]?.id ?? null;
  const activeDumpId = resolveSpinsDumpId(query.dump, dumps);

  function hrefFor(patch: Partial<SpinsQuery>) {
    const merged = mergeQuery(query, patch, dumps);
    return `${pathname}${spinsQueryString(merged, {}, latestDumpId)}`;
  }

  function go(patch: Partial<SpinsQuery>) {
    const href = hrefFor(patch);
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  }

  function intent(patch: Partial<SpinsQuery>) {
    router.prefetch(hrefFor(patch));
  }

  useEffect(() => {
    for (const report of SPINS_REPORT_KINDS) {
      router.prefetch(hrefFor({ report, dump: null }));
    }
    for (const weeks of SPINS_PERIOD_WEEKS) {
      router.prefetch(hrefFor({ weeks, dump: null }));
    }
    for (const dump of dumps) {
      router.prefetch(hrefFor({ dump: dump.id }));
    }
    for (const scope of SPINS_SCOPES) {
      router.prefetch(hrefFor({ scope }));
    }
  }, [pathname, query, router, dumps, latestDumpId]);

  return (
    <div className="sticky top-16 z-40 -mx-4 mb-6 border-b border-line bg-foam px-4 py-3 md:-mx-8 md:px-8">
      <div className="flex flex-col items-start gap-2.5">
        {dumps.length > 0 && activeDumpId ? (
          <DumpStepper
            dumps={dumps}
            activeId={activeDumpId}
            onIntent={(dump) => intent({ dump })}
            onChange={(dump) => go({ dump })}
          />
        ) : null}
        <div className="max-w-full overflow-x-auto">
          <SlideToggle
            label="Report"
            value={query.report}
            options={SPINS_REPORT_KINDS.map((report) => ({ id: report, label: reportLabel(report) }))}
            onIntent={(report) => intent({ report, dump: null })}
            onChange={(report) => go({ report: report satisfies SpinsReportKind, dump: null })}
          />
        </div>
        <div className="max-w-full overflow-x-auto">
          <SlideToggle
            label="SPINS period"
            value={String(query.weeks) as WeeksKey}
            options={weeksOptions}
            onIntent={(weeks) => intent({ weeks: Number(weeks) as SpinsPeriodWeeks, dump: null })}
            onChange={(weeks) => go({ weeks: Number(weeks) as SpinsPeriodWeeks, dump: null })}
          />
        </div>
        <div className="max-w-full overflow-x-auto">
          <SlideToggle
            label="Brand scope"
            value={query.scope}
            options={SPINS_SCOPES.map((scope) => ({ id: scope, label: scopeLabels[scope] }))}
            onIntent={(scope) => intent({ scope })}
            onChange={(scope) => go({ scope: scope satisfies SpinsScope })}
          />
        </div>
      </div>
    </div>
  );
}

function DumpStepper({
  dumps,
  activeId,
  onChange,
  onIntent,
}: {
  dumps: SpinsDumpOption[];
  activeId: string;
  onChange: (id: string) => void;
  onIntent: (id: string) => void;
}) {
  const index = Math.max(0, dumps.findIndex((dump) => dump.id === activeId));
  const older = dumps[index + 1] ?? null;
  const newer = index > 0 ? dumps[index - 1] : null;
  const label = dumps[index]?.label ?? "Data dump";

  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-heading/[0.06] p-1" role="group" aria-label="Data dump">
      <button
        type="button"
        aria-label="Older data drop"
        disabled={!older}
        onMouseEnter={() => older && onIntent(older.id)}
        onFocus={() => older && onIntent(older.id)}
        onClick={() => older && onChange(older.id)}
        className="flex h-8 w-8 items-center justify-center rounded-full text-heading disabled:text-muted/40"
      >
        <Arrow direction="left" />
      </button>
      <span className="min-w-[7.5rem] rounded-full bg-paper px-4 py-1.5 text-center text-[11px] font-semibold tracking-[0.08em] text-heading shadow-[0_1px_2px_rgba(15,23,42,0.12)] ring-1 ring-lime">
        {label}
      </span>
      <button
        type="button"
        aria-label="Newer data drop"
        disabled={!newer}
        onMouseEnter={() => newer && onIntent(newer.id)}
        onFocus={() => newer && onIntent(newer.id)}
        onClick={() => newer && onChange(newer.id)}
        className="flex h-8 w-8 items-center justify-center rounded-full text-heading disabled:text-muted/40"
      >
        <Arrow direction="right" />
      </button>
    </div>
  );
}

function Arrow({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
      <path
        d={direction === "left" ? "M10 3 L5 8 L10 13" : "M6 3 L11 8 L6 13"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function mergeQuery(query: SpinsQuery, patch: Partial<SpinsQuery>, dumps: SpinsDumpOption[]) {
  const next: SpinsQuery = { ...query, ...patch };
  if (patch.report !== undefined || patch.weeks !== undefined) {
    if (patch.dump === undefined) next.dump = null;
  }
  if (patch.dump) {
    next.dump = resolveSpinsDumpId(patch.dump, dumps);
  }
  return next;
}