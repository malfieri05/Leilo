"use client";

import { useEffect, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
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

  const detail = `${reportLabel(query.report)}, ${query.weeks} weeks, ${scopeLabels[query.scope]}`;

  return (
    <div className="sticky top-16 z-40 mb-5">
      <div className="ark-surface ark-surface-flat rounded-2xl border border-line/90 px-3.5 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)] sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
          {dumps.length > 0 && activeDumpId ? (
            <FilterStrip label="Drop">
              <DumpStepper
                dumps={dumps}
                activeId={activeDumpId}
                onIntent={(dump) => intent({ dump })}
                onChange={(dump) => go({ dump })}
              />
            </FilterStrip>
          ) : null}
          <FilterStrip label="Report">
            <SlideToggle
              size="comfortable"
              label="Report"
              value={query.report}
              selectedTextClass="text-sky"
              thumbRingClass="ring-sky"
              options={SPINS_REPORT_KINDS.map((report) => ({ id: report, label: reportLabel(report) }))}
              onIntent={(report) => intent({ report, dump: null })}
              onChange={(report) => go({ report: report satisfies SpinsReportKind, dump: null })}
            />
          </FilterStrip>
          <FilterStrip label="Period">
            <SlideToggle
              size="comfortable"
              label="SPINS period"
              value={String(query.weeks) as WeeksKey}
              options={weeksOptions}
              selectedTextClass="text-sky"
              thumbRingClass="ring-sky"
              onIntent={(weeks) => intent({ weeks: Number(weeks) as SpinsPeriodWeeks, dump: null })}
              onChange={(weeks) => go({ weeks: Number(weeks) as SpinsPeriodWeeks, dump: null })}
            />
          </FilterStrip>
          <FilterStrip label="Scope">
            <SlideToggle
              size="comfortable"
              label="Brand scope"
              value={query.scope}
              selectedTextClass="text-sky"
              thumbRingClass="ring-sky"
              options={SPINS_SCOPES.map((scope) => ({ id: scope, label: scopeLabels[scope] }))}
              onIntent={(scope) => intent({ scope })}
              onChange={(scope) => go({ scope: scope satisfies SpinsScope })}
            />
          </FilterStrip>
          <p className="ml-auto hidden min-w-0 truncate text-right text-xs leading-snug text-muted xl:block" title={detail}>
            {detail}
          </p>
        </div>
      </div>
    </div>
  );
}

function FilterStrip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="inline-flex min-w-0 items-center gap-1.5">
      <span className="shrink-0 text-xs font-medium italic text-muted">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">{children}</div>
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
      <span className="min-w-[7.5rem] rounded-full bg-paper px-4 py-1.5 text-center text-[11px] font-semibold tracking-[0.08em] text-heading shadow-[0_1px_2px_rgba(15,23,42,0.12)] ring-1 ring-sky">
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