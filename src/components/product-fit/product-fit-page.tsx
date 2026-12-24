"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import {
  recalculateFitAction,
  resetFitRulesAction,
  setFitRuleAction,
  setFitSettingAction,
  type FitActionResult,
} from "@/app/(dashboard)/admin/product-fit/actions";
import { DataTable, EmptyRows, Td, Th } from "@/components/directory/directory-ui";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { SheetCsv } from "@/components/table-csv";
import { FIT_RULE_LABELS, FIT_RULES, type FitRule } from "@/config/product-fit";
import type { ExportSheet } from "@/lib/export/types";
import { POD_KIND_LABELS, POD_KINDS, type PodKind } from "@/lib/pods/events";
import type { GridCell, GridRow, ProductFitGrid } from "@/lib/product-fit/grid";
import { formatShare } from "@/lib/product-fit/model";
import type { FitLogEntry } from "@/lib/product-fit/store";

export const FIT_TIPS = {
  rules:
    "Always: a fit; POD Gaps flags it at every location of this Industry Type that never ordered it. Never: not a fit; never flagged. Auto: a fit when enough peers carry it (see the settings above).",
  adoption:
    "Peer adoption: the share of this Industry Type's active locations (a paid order in the last 90 days) that bought the product type in the last 12 months. Locations with no Industry Type are compared with all active locations. Retired SKUs, samplers and non-product lines never count.",
  threshold: "Auto is a fit when at least this share of the Industry Type's active locations bought the product type in the last 12 months.",
  minimum: "Auto is never a fit for an Industry Type with fewer active locations than this, since a handful of stores says little.",
  flagging:
    "LOCATIONS POD Gaps lists (not Past customers) of this Industry Type that never ordered the product type, counted when the cell is a fit.",
  active: "LOCATIONS of this Industry Type with a paid order in the last 90 days.",
  withOpportunity: "LOCATIONS POD Gaps lists (not Past customers) of this Industry Type with at least one product opportunity.",
  log: "The last 200 changes: rules, settings, resets, and when POD Gaps started using them (Recalculate now, or the sync after a change).",
};

type Notice = FitActionResult;

export function ProductFitPage({
  grid,
  sheet,
  pending,
  appliedAt,
  appliedBy,
  log,
}: {
  grid: ProductFitGrid;
  sheet: ExportSheet;
  pending: boolean;
  appliedAt: string | null;
  appliedBy: string | null;
  log: FitLogEntry[];
}) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, startTransition] = useTransition();

  const run = (action: () => Promise<FitActionResult>, after?: (result: FitActionResult) => void) =>
    startTransition(async () => {
      try {
        const result = await action();
        setNotice(result);
        after?.(result);
      } catch {
        setNotice({ ok: false, message: "That did not go through. Refresh the page and try again." });
      }
    });

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-line bg-card px-4 py-3 text-sm" role={notice.ok ? "status" : "alert"}>
          <p className={notice.ok ? "text-ink" : "text-hibiscus"}>{notice.message}</p>
          <button type="button" className="shrink-0 text-muted hover:text-heading" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      ) : null}

      <Panel title="Settings" csv={false} infoTip={FIT_TIPS.rules}>
        <div className="flex flex-col gap-5 text-sm">
          <p className={pending ? "text-heading" : "text-muted"}>
            {pending
              ? "Some changes below are not in POD Gaps yet. They apply after the next sync, or now with Recalculate now."
              : appliedAt
                ? `POD Gaps uses these rules since ${when(appliedAt)}, ${clock(appliedAt)}${appliedBy ? ` (${appliedBy === "sync" ? "after a sync" : appliedBy})` : ""}.`
                : "POD Gaps uses the starting rules."}
          </p>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <SettingField
              label="Peer adoption threshold"
              tip={FIT_TIPS.threshold}
              suffix="%"
              value={Math.round(grid.settings.minAdoption * 10_000) / 100}
              min={0}
              max={100}
              step={0.1}
              busy={busy}
              onSave={(value, done) => run(() => setFitSettingAction("minAdoption", value), done)}
            />
            <SettingField
              label="Minimum active stores"
              tip={FIT_TIPS.minimum}
              value={grid.settings.minActive}
              min={1}
              max={100_000}
              step={1}
              busy={busy}
              onSave={(value, done) => run(() => setFitSettingAction("minActive", value), done)}
            />
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(recalculateFitAction)}>
                Recalculate now
              </button>
              {confirmReset ? (
                <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Reset to the starting rules?">
                  <span className="text-heading">Reset every rule and setting?</span>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(resetFitRulesAction, () => setConfirmReset(false))}>
                    Yes, reset
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" autoFocus onClick={() => setConfirmReset(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirmReset(true)}>
                  Reset to starting rules
                </button>
              )}
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        title="Rules by Industry Type"
        action={`${grid.rows.length} Industry Types · locations`}
        infoTip={FIT_TIPS.adoption}
        csv={<SheetCsv title="Product Fit" sheet={sheet} />}
      >
        <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            Always · Auto · Never <InfoTip text={FIT_TIPS.rules} ariaLabel="What Always, Auto and Never mean" />
          </span>
          <span className="inline-flex items-center gap-1.5">
            Peer adoption <InfoTip text={FIT_TIPS.adoption} ariaLabel="How peer adoption is counted" />
          </span>
          <span>Each change saves at once.</span>
        </p>
        <div className="overflow-x-auto">
          <table className="data-table w-full min-w-[60rem] text-left text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-[8.5rem] bg-[var(--surface)]">Industry Type</th>
                {POD_KINDS.map((kind) => (
                  <th key={kind}>{POD_KIND_LABELS[kind]}</th>
                ))}
                <th className="text-right">
                  <span className="inline-flex items-center justify-end gap-1.5">
                    Active locations <InfoTip text={FIT_TIPS.active} ariaLabel="How active locations are counted" placement="below-end" />
                  </span>
                </th>
                <th className="text-right">
                  <span className="inline-flex items-center justify-end gap-1.5">
                    Locations with an opportunity <InfoTip text={FIT_TIPS.withOpportunity} ariaLabel="How locations with an opportunity are counted" placement="below-end" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((row) => (
                <tr key={row.industry || "(blank)"}>
                  <td className="sticky left-0 z-10 min-w-[8.5rem] bg-[var(--surface)] align-top">
                    <Link href={podGapsHref(row)} className="font-semibold text-heading hover:underline">
                      {row.label}
                    </Link>
                    {row.industry ? null : <span className="mt-0.5 block text-xs text-muted">Compared with all active stores</span>}
                  </td>
                  {POD_KINDS.map((kind) => (
                    <RuleCell key={kind} row={row} kind={kind} cell={row.cells[kind]} busy={busy} onError={setNotice} />
                  ))}
                  <td className="text-right align-top tabular-nums">{count(row.active)}</td>
                  <td className="text-right align-top tabular-nums">
                    {count(row.withOpportunity)}
                    <span className="block text-xs text-muted">of {count(row.listed)} listed</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-heading">
                <td className="sticky left-0 z-10 min-w-[8.5rem] bg-[var(--surface)]">All Industry Types</td>
                {POD_KINDS.map((kind) => {
                  const column = grid.columns[kind];
                  return (
                    <td key={kind} className="align-top">
                      Flagging · {count(column.flagging)} locations
                      <span className="block text-xs font-normal text-muted">
                        {formatShare(column.active ? column.buyers / column.active : null)} of all active stores carry it
                      </span>
                    </td>
                  );
                })}
                <td className="text-right align-top tabular-nums">{count(grid.totals.active)}</td>
                <td className="text-right align-top tabular-nums">
                  {count(grid.totals.withOpportunity)}
                  <span className="block text-xs font-normal text-muted">of {count(grid.totals.listed)} listed</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <Panel title="Change log" infoTip={FIT_TIPS.log}>
        {log.length ? (
          <DataTable>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>Change</Th>
                <Th>From</Th>
                <Th>To</Th>
              </tr>
            </thead>
            <tbody>
              {log.map((entry) => (
                <tr key={entry.id}>
                  <Td nowrap muted>
                    {when(entry.at)}, {clock(entry.at)}
                  </Td>
                  <Td>{entry.actor === "sync" ? "Sync" : entry.actor}</Td>
                  <Td>{changeLabel(entry)}</Td>
                  <Td muted>{valueLabel(entry, entry.from)}</Td>
                  <Td>{valueLabel(entry, entry.to)}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyRows>No changes yet. Every Industry Type uses its starting rule.</EmptyRows>
        )}
      </Panel>
    </div>
  );
}

function RuleCell({
  row,
  kind,
  cell,
  busy,
  onError,
}: {
  row: GridRow;
  kind: PodKind;
  cell: GridCell;
  busy: boolean;
  onError: (notice: Notice) => void;
}) {
  const [rule, setRule] = useState<FitRule>(cell.rule);
  const [shown, setShown] = useState<FitRule>(cell.rule);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [, startTransition] = useTransition();
  // The page refreshes after each save (or a reset); take the saved rule from it.
  if (shown !== cell.rule) {
    setShown(cell.rule);
    setRule(cell.rule);
  }
  useEffect(() => {
    if (state !== "saved") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const change = (next: FitRule) => {
    const before = rule;
    setRule(next);
    setState("saving");
    startTransition(async () => {
      try {
        const result = await setFitRuleAction(row.industry, kind, next);
        if (!result.ok) throw new Error(result.message);
        setState("saved");
      } catch (error) {
        setRule(before);
        setState("idle");
        onError({ ok: false, message: error instanceof Error && error.message ? error.message : "That did not save. Try again." });
      }
    });
  };

  return (
    <td className="min-w-[9.5rem] align-top">
      <div className="flex items-center gap-2">
        <select
          aria-label={`${row.label} × ${POD_KIND_LABELS[kind]}`}
          className="field !min-h-8 w-[6.5rem] !py-1 text-sm"
          value={rule}
          disabled={busy || state === "saving"}
          onChange={(event) => change(event.target.value as FitRule)}
        >
          {FIT_RULES.map((option) => (
            <option key={option} value={option}>
              {FIT_RULE_LABELS[option]}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted" aria-live="polite">
          {state === "saving" ? "Saving…" : state === "saved" ? <span className="badge badge-good">Saved</span> : null}
        </span>
      </div>
      <div className="mt-1.5 text-xs leading-5 text-muted">
        <span className="block">{formatShare(cell.adoption)} carry it</span>
        <span className="block">
          {count(cell.active)} active {row.industry ? "locations" : "locations (all)"}
        </span>
        <span className={`block ${cell.fit ? "font-semibold text-heading" : ""}`}>
          {cell.fit ? `Flagging · ${count(cell.flagging)} ${cell.flagging === 1 ? "location" : "locations"}` : "Not flagging"}
        </span>
        {cell.why ? <span className="block">{cell.why}</span> : null}
      </div>
    </td>
  );
}

function SettingField({
  label,
  tip,
  suffix,
  value,
  min,
  max,
  step,
  busy,
  onSave,
}: {
  label: string;
  tip: string;
  suffix?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  busy: boolean;
  onSave: (value: number, done: (result: FitActionResult) => void) => void;
}) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  const [saved, setSaved] = useState(false);
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(timer);
  }, [saved]);

  const save = (event?: FormEvent) => {
    event?.preventDefault();
    const next = Number(text);
    if (text.trim() === "" || next === value) return;
    onSave(next, (result) => {
      if (result.ok) setSaved(true);
      else setText(String(value));
    });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-1">
      <span className="inline-flex items-center gap-1.5 text-xs text-muted">
        {label} <InfoTip text={tip} ariaLabel={`About ${label.toLowerCase()}`} />
      </span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          aria-label={label}
          className="field !min-h-8 w-24 !py-1 tabular-nums"
          min={min}
          max={max}
          step={step}
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => save()}
        />
        {suffix ? <span className="text-muted">{suffix}</span> : null}
        {saved ? <span className="badge badge-good">Saved</span> : null}
      </span>
    </form>
  );
}

function podGapsHref(row: GridRow) {
  return `/pod-gaps?${new URLSearchParams({ industry: row.label, gap: "opportunity" })}`;
}

const SETTING_LABELS: Record<string, string> = { minAdoption: "Peer adoption threshold", minActive: "Minimum active stores" };

function changeLabel(entry: FitLogEntry) {
  if (entry.action === "rule") return `${entry.industry || "No Industry Type"} × ${entry.kind ? POD_KIND_LABELS[entry.kind] : "?"}`;
  if (entry.action === "setting") return SETTING_LABELS[entry.setting ?? ""] ?? entry.setting ?? "Setting";
  if (entry.action === "reset") return "Reset to starting rules";
  return entry.actor === "sync" ? "POD Gaps started using the rules (sync)" : "POD Gaps started using the rules (Recalculate now)";
}

function valueLabel(entry: FitLogEntry, value: string | null) {
  if (value == null) return "—";
  if (entry.action === "rule") return FIT_RULE_LABELS[value as FitRule] ?? value;
  if (entry.action === "setting" && entry.setting === "minAdoption") return `${Math.round(Number(value) * 10_000) / 100}%`;
  if (entry.action === "apply") return "—";
  return value;
}

const count = (value: number) => value.toLocaleString("en-US");

/** Pacific time, so the server and the browser print the same text. */
function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}
