"use client";

import dynamic from "next/dynamic";
import { useRef, useState, useTransition } from "react";
import {
  deleteLeadReportAction, openLeadReportAction, refreshLeadLicensesAction, runLeadReportAction,
} from "@/app/(dashboard)/lead-gen/find-leads-actions";
import { InfoTip } from "@/components/info-tip";
import { LeadForm, type LeadFormValues } from "@/components/lead-finder/lead-form";
import { LeadResults } from "@/components/lead-finder/lead-results";
import { Panel } from "@/components/panel";
import { LICENSE_STATES } from "@/config/lead-finder";
import { describeFilters } from "@/lib/lead-finder/filters";
import type { LeadReport, SourceNote } from "@/lib/lead-finder/report";
import type { SavedReport } from "@/lib/lead-finder/run";

const LeadMap = dynamic(() => import("@/components/lead-finder/lead-map"), {
  ssr: false,
  loading: () => <div className="h-[60vh] min-h-[420px] rounded-2xl border border-line" aria-busy />,
});

const ABOUT =
  "Lists open stores of one Industry Type that are not in HubSpot. It counts store LOCATIONS, sorted by the nearest current customer. There is no lead score: the scores we tested did not pick out strong customers reliably, so the order says nothing about how well a store would sell.";

type Open = { saved: SavedReport; report: LeadReport };

export function LeadFinder({
  partners, saved: initialSaved, sources: initialSources, email, admin, unavailable,
}: {
  partners: { id: string; name: string }[];
  saved: SavedReport[];
  sources: SourceNote[];
  email: string;
  admin: boolean;
  unavailable: boolean;
}) {
  const [values, setValues] = useState<LeadFormValues>({});
  const [saved, setSaved] = useState(initialSaved);
  const [sources, setSources] = useState(initialSources);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"run" | "open" | null>(null);
  const [, start] = useTransition();
  const result = useRef<HTMLDivElement>(null);
  const loaded = sources.some((source) => source.key === "places");

  const show = (kind: "run" | "open", load: () => Promise<Open | { error: string }>) => {
    setBusy(kind);
    setError(null);
    start(async () => {
      try {
        const next = await load();
        if ("error" in next) return setError(next.error);
        setOpen(next);
        if (kind === "run") setSaved((list) => [next.saved, ...list.filter((item) => item.id !== next.saved.id)]);
        requestAnimationFrame(() => result.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
      } catch {
        setError("The report did not finish. Check your connection and try again.");
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <Panel title="Find New Leads" className="mb-6" csv={false} titleAside={<InfoTip text={ABOUT} title="About this report" ariaLabel="About Find New Leads" />}>
      <div className="flex flex-col gap-5">
        {unavailable || !loaded ? (
          <p className="text-sm text-muted">{unavailable ? "The lead tables could not be read. Reload the page to try again." : "The store data has not been loaded yet. An admin has to load it before a report can run."}</p>
        ) : null}
        <LeadForm
          values={values}
          onChange={setValues}
          onRun={() => show("run", () => runLeadReportAction(values))}
          running={busy === "run"}
          disabled={busy != null || unavailable || !loaded}
          partners={partners}
        />
        <p role="status" aria-live="polite" className={error ? "text-sm font-medium text-heading" : "sr-only"}>
          {error ?? (busy === "run" ? "Running the report" : busy === "open" ? "Opening the report" : open ? `${open.report.counts.leads} new leads` : "")}
        </p>

        {saved.length ? (
          <details className="rounded-2xl border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-heading">Saved reports ({saved.length})</summary>
            <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto">
              {saved.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                  <button
                    type="button"
                    className="min-w-0 flex-1 basis-64 text-left"
                    aria-current={open?.saved.id === item.id ? "true" : undefined}
                    disabled={busy != null}
                    onClick={() => show("open", () => openLeadReportAction(item.id))}
                  >
                    <span className="block text-sm font-medium text-heading hover:underline">{describeFilters(item.filters)}</span>
                    <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                      {item.leads.toLocaleString("en-US")} leads · {when(item.ranAt)} · {item.ranBy}
                    </span>
                  </button>
                  {admin || item.ranBy === email ? (
                    <DeleteButton
                      label={describeFilters(item.filters)}
                      onDelete={async () => {
                        const done = await deleteLeadReportAction(item.id).catch(() => ({ error: "The report was not deleted. Check your connection and try again." }));
                        if ("error" in done) return setError(done.error);
                        setSaved((list) => list.filter((other) => other.id !== item.id));
                        setOpen((current) => (current?.saved.id === item.id ? null : current));
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <div ref={result} className="scroll-mt-24 empty:hidden">
          {open ? <LeadResults key={open.saved.id} saved={open.saved} report={open.report} map={<LeadMap report={open.report} />} /> : null}
        </div>

        {loaded ? <SourceList sources={open?.report.sources ?? sources} /> : null}
        {admin ? <AdminRefresh sources={sources} onDone={(source) => setSources((list) => [...list.filter((item) => item.key !== source.key), source])} /> : null}
      </div>
    </Panel>
  );
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });
}

function DeleteButton({ label, onDelete }: { label: string; onDelete: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={busy}
      aria-label={`${sure ? "Confirm delete" : "Delete"} ${label}`}
      onBlur={() => setSure(false)}
      onClick={async () => {
        if (!sure) return setSure(true);
        setBusy(true);
        await onDelete().finally(() => setBusy(false));
      }}
    >
      {sure ? "Confirm" : "Delete"}
    </button>
  );
}

const SOURCE_TEXT: Record<string, { name: string; href: string; credit?: string }> = {
  places: { name: "Overture Maps places", href: "https://docs.overturemaps.org/attribution/", credit: "© Overture Maps Foundation and its contributors" },
  acs: { name: "Census ACS 5-year", href: "https://www.census.gov/programs-surveys/acs" },
  jobs: { name: "Census LEHD jobs", href: "https://lehd.ces.census.gov/data/" },
  religion: { name: "2020 U.S. Religion Census", href: "https://www.usreligioncensus.org/", credit: "Grammich et al. 2022, Association of Statisticians of American Religious Bodies" },
  "license-FL": { name: "Florida DBPR licenses", href: "https://www2.myfloridalicense.com/" },
  "license-CA": { name: "California ABC licenses", href: "https://www.abc.ca.gov/licensing/licensing-reports/" },
  "license-TX": { name: "Texas TABC licenses", href: "https://data.texas.gov/d/7hf9-qc9f" },
  "license-NY": { name: "New York SLA licenses", href: "https://data.ny.gov/d/9s3h-dpkz" },
  "license-CO": { name: "Colorado LED licenses", href: "https://data.colorado.gov/d/ier5-5ms2" },
};

function SourceList({ sources }: { sources: SourceNote[] }) {
  const order = Object.keys(SOURCE_TEXT);
  return (
    <p className="text-xs leading-relaxed text-muted">
      Sources:{" "}
      {sources.filter((source) => SOURCE_TEXT[source.key]).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).map((source, at) => {
        const item = SOURCE_TEXT[source.key];
        return (
          <span key={source.key}>
            {at ? "; " : ""}
            <a href={item.href} target="_blank" rel="noopener noreferrer" className="underline hover:text-heading">{item.name}</a>, {source.date}
            {item.credit ? ` (${item.credit})` : ""}
          </span>
        );
      })}
      .
    </p>
  );
}

function AdminRefresh({ sources, onDone }: { sources: SourceNote[]; onDone: (source: SourceNote) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const places = sources.find((source) => source.key === "places");
  return (
    <details className="rounded-2xl border border-line px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-heading">Refresh the data <span className="font-normal text-muted">admins only</span></summary>
      <div className="mt-3 flex flex-col gap-3 text-sm">
        <p className="text-muted">Nothing refreshes on a schedule. Each button downloads one state&apos;s official license file and replaces the saved one.</p>
        <div className="flex flex-wrap gap-2">
          {LICENSE_STATES.map((state) => {
            const source = sources.find((item) => item.key === `license-${state}`);
            return (
              <button
                key={state}
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy != null}
                title={source ? `Last refreshed ${source.date}` : "Not loaded yet"}
                onClick={async () => {
                  setBusy(state);
                  setNote("");
                  try {
                    const done = await refreshLeadLicensesAction(state);
                    if ("error" in done) setNote(done.error);
                    else {
                      setNote(`${state}: ${done.count.toLocaleString("en-US")} active licenses saved.`);
                      onDone({ key: `license-${state}`, date: done.date, loadedAt: new Date().toISOString() });
                    }
                  } catch {
                    setNote("The refresh did not finish. The saved licenses were kept.");
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === state ? "Refreshing…" : `${state} licenses`}
              </button>
            );
          })}
        </div>
        <p role="status" className="empty:hidden">{note}</p>
        <p className="text-muted">
          The store, Census, jobs and religion data is too large to download from this page. It is refreshed with one command, described in docs/lead-finder.md.
          {places ? ` Store data date: ${places.date}, loaded ${when(places.loadedAt)}.` : ""}
        </p>
      </div>
    </details>
  );
}
