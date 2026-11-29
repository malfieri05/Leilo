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
        {dumps.length > 0 ? (
          <div className="max-w-full overflow-x-auto">
            <SlideToggle
              label="Data dump"
              value={activeDumpId ?? dumps[0].id}
              options={dumps.map((dump) => ({ id: dump.id, label: dump.label }))}
              onIntent={(dump) => intent({ dump })}
              onChange={(dump) => go({ dump })}
            />
          </div>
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