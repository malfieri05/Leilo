"use client";

import { saveGoalAction } from "@/app/(dashboard)/goals/actions";
import { useGoalEditor } from "@/components/goals/goal-editing";
import { countsLocations } from "@/lib/goals/metrics";
import { Amount, GoalInfo, PaceChip, ProgressBar, SumCheckLine, SumCheckMark, TerritoryChip, shortDate } from "@/components/goals/goal-parts";
import type { GoalResult } from "@/lib/goals/evaluate";
import { formatGrowth, type Goal } from "@/lib/goals/model";
import { PLAN_CHECK_TOLERANCE } from "@/config/goals";

export type GoalItem = { goal: Goal; result: GoalResult };
export type Frame = { year: number; started: boolean };

/** Under this card width a row becomes two lines: the name, then its numbers with their own labels. */
const CELL = "@max-[33rem]:block @max-[33rem]:!border-0 @max-[33rem]:!p-0 @max-[33rem]:text-left";
const LABEL = "hidden text-[10px] text-muted @max-[33rem]:block";

export function KpiTiles({ items, frame }: { items: GoalItem[]; frame: Frame }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr))" }}>
      {items.map((item) => (
        <KpiTile key={item.goal.id} {...item} frame={frame} />
      ))}
    </div>
  );
}

function KpiTile({ goal, result, frame }: GoalItem & { frame: Frame }) {
  const last = frame.year - 1;
  // Until Jan 1 there is no number for the goal year, so the tile leads with the one it starts from.
  const waiting = result.now == null && !frame.started;
  return (
    <div className="tile min-w-0 !px-4 !py-3">
      <div className="flex items-center gap-1.5">
        <p className="tile-label min-w-0 flex-1 !leading-tight !tracking-[0.04em]">
          {goal.name}
          {countsLocations(goal.metric) ? <span className="font-medium normal-case tracking-normal"> (locations)</span> : null}
        </p>
        <HistoryButton goal={goal} />
        <SumCheckMark checks={result.checks} />
        <GoalInfo goal={goal} result={result} />
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <p className="tile-value !text-[26px]">
          <Amount value={waiting ? result.baseline : result.now} unit={goal.unit} />
        </p>
        <PaceChip result={result} unit={goal.unit} />
      </div>
      <div className="mt-2">
        <ProgressBar result={result} unit={goal.unit} />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted">
        <span>
          {last} <Amount value={result.baseline} unit={goal.unit} className="font-semibold text-ink" />
          {result.growth != null ? <span title="Now against the same dates last year"> · now {formatGrowth(result.growth)}</span> : null}
          {result.baseline != null && !result.baselineFinal ? " · not final" : null}
        </span>
        <span>
          Goal <Amount value={result.goal} unit={goal.unit} className="font-semibold text-ink" />
          {result.goalGrowth != null ? ` (${formatGrowth(result.goalGrowth)})` : null}
        </span>
      </p>
    </div>
  );
}

export function NumberTable({ items, frame }: { items: GoalItem[]; frame: Frame }) {
  const last = frame.year - 1;
  const open = items.some((item) => item.goal.type === "auto" && !item.result.baselineFinal);
  return (
    <table className="goal-table data-table w-full text-sm">
      <thead className="@max-[33rem]:sr-only">
        <tr>
          <th scope="col">Goal</th>
          <th scope="col" className="num">
            {last}
            {open ? <span className="block text-[10px] font-medium normal-case tracking-normal">not final</span> : null}
          </th>
          <th scope="col" className="num whitespace-nowrap">{frame.year} goal</th>
          <th scope="col" className="num whitespace-nowrap">{frame.year} now</th>
          <th scope="col" className="whitespace-nowrap">% of goal</th>
          <th scope="col" className="num">Pace</th>
        </tr>
      </thead>
      <tbody>
        {items.map(({ goal, result }) => (
          <tr key={goal.id} className="@max-[33rem]:grid @max-[33rem]:grid-cols-4 @max-[33rem]:gap-x-3 @max-[33rem]:gap-y-1 @max-[33rem]:border-t @max-[33rem]:border-line @max-[33rem]:py-2 @max-[33rem]:first:border-0">
            <td className={`${CELL} w-full min-w-36 @max-[33rem]:col-span-3 @max-[33rem]:w-auto`}>
              <span className="flex items-center gap-1.5">
                <span className="font-semibold text-heading">
                  {goal.name}
                  {countsLocations(goal.metric) ? <span className="text-xs font-normal text-muted"> (locations)</span> : null}
                </span>
                <SumCheckMark checks={result.checks} />
                <GoalInfo goal={goal} result={result} />
                <HistoryButton goal={goal} />
              </span>
              <GoalNote goal={goal} />
            </td>
            <td className={`${CELL} num @max-[33rem]:order-1`}>
              <span className={LABEL}>{last}</span>
              <Amount value={result.baseline} unit={goal.unit} />
            </td>
            <td className={`${CELL} num @max-[33rem]:order-1`}>
              <span className={LABEL}>Goal</span>
              <Amount value={result.goal} unit={goal.unit} className="font-semibold text-heading" />
              <Growth value={result.goalGrowth} title={`Goal against ${last}`} />
            </td>
            <td className={`${CELL} num @max-[33rem]:order-1`}>
              <span className={LABEL}>Now</span>
              <Amount value={result.now} unit={goal.unit} />
              <Growth value={result.growth} title={`Against the same dates of ${last}`} />
              {result.through ? <span className="block text-[10px] text-muted">to {shortDate(result.through)}</span> : null}
            </td>
            <td className={`${CELL} min-w-24 !align-middle @max-[33rem]:min-w-0 @max-[33rem]:order-1 @max-[33rem]:w-auto @max-[33rem]:self-end`}>
              <ProgressBar result={result} unit={goal.unit} />
            </td>
            <td className={`${CELL} num !pr-0 @max-[33rem]:justify-self-end`}>
              <PaceChip result={result} unit={goal.unit} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Growth({ value, title }: { value: number | null; title: string }) {
  if (value == null) return null;
  return (
    <span className="block text-[11px] leading-tight text-muted" title={title}>
      {formatGrowth(value)}
    </span>
  );
}

export function GoalNote({ goal }: { goal: Goal }) {
  const text = [goal.owner, goal.notes].filter(Boolean).join(" · ");
  return text ? <span className="block text-xs leading-snug text-muted">{text}</span> : null;
}

export function Checklist({ items, tags }: { items: GoalItem[]; tags: boolean }) {
  return (
    <ul className="goal-list gap-x-6 @min-[36rem]:columns-2">
      {items.map(({ goal, result }) => (
        <li key={goal.id} className="flex break-inside-avoid items-start gap-2 border-t border-line py-1.5 text-sm first:border-t-0">
          {goal.type === "checkbox" ? <CheckButton goal={goal} /> : <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-1.5">
              <span className={`font-semibold ${goal.done ? "text-muted" : "text-heading"}`}>{goal.name}</span>
              {goal.info ? <GoalInfo goal={goal} result={result} /> : null}
              {goal.type === "status" && goal.statusText ? <span className="text-xs text-ink">{goal.statusText}</span> : null}
            </span>
            <GoalNote goal={goal} />
          </span>
          {goal.done ? <span className="shrink-0 whitespace-nowrap text-xs text-up">Done{goal.doneOn ? ` ${shortDate(goal.doneOn)}` : ""}</span> : null}
          {tags ? <TerritoryChip territory={goal.territory} /> : null}
        </li>
      ))}
    </ul>
  );
}

/** The box itself. Editors can tick it at any time, in or out of edit mode. */
export function CheckButton({ goal }: { goal: Goal }) {
  const { canEdit, busy, run } = useGoalEditor();
  if (!canEdit) return <DoneBox done={goal.done} />;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={goal.done}
      aria-label={goal.name}
      disabled={busy}
      className="shrink-0 rounded hover:ring-2 hover:ring-sky/40"
      onClick={() => void run(() => saveGoalAction(goal.id, { done: !goal.done }))}
    >
      <DoneBox done={goal.done} />
    </button>
  );
}

/** Opens a manual goal's typed-in numbers. */
function HistoryButton({ goal }: { goal: Goal }) {
  const { openHistory, canEdit } = useGoalEditor();
  if (goal.type !== "manual") return null;
  return (
    <button type="button" className="shrink-0 text-xs font-semibold text-link hover:underline" onClick={() => openHistory(goal.id)}>
      {canEdit ? "Entries" : "History"}
    </button>
  );
}

export function DoneBox({ done }: { done: boolean }) {
  return (
    <span
      role="img"
      aria-label={done ? "Done" : "Not done"}
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[11px] font-bold leading-none ${done ? "border-transparent bg-up text-surface" : "border-muted/60"}`}
    >
      {done ? "✓" : ""}
    </span>
  );
}

/**
 * The sum checks that belong on a card: those whose parts are listed on it. `checks` are [goal the parts add up to,
 * check] pairs.
 */
export function CardChecks({ checks }: { checks: { name: string; check: GoalResult["checks"][number] }[] }) {
  if (!checks.length) return null;
  return (
    <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
      {checks.map(({ name, check }) => (
        <SumCheckLine key={`${name} ${check.label}`} check={check} prefix={name} />
      ))}
    </div>
  );
}

/**
 * The plan check beside a revenue-per-customer goal: customer goal × revenue-per-customer goal against the total
 * revenue goal. Green within PLAN_CHECK_TOLERANCE. Worked out from the saved goals, so an edit to any of them shows here.
 */
export function PlanChecks({ items }: { items: GoalItem[] }) {
  const checks = items.flatMap(({ goal, result }) => (result.plan ? [{ goal, plan: result.plan }] : []));
  if (!checks.length) return null;
  return (
    <div className="mt-2 space-y-2">
      {checks.map(({ goal, plan }) => {
        const match = plan.status === "match";
        const gap = `${plan.gap >= 0 ? "+" : "−"}${Math.abs(plan.gap * 100).toFixed(Math.abs(plan.gap) < 0.001 ? 2 : 1)}%`;
        return (
          <div key={goal.id} className={`rounded-md border px-3 py-2 text-xs ${match ? "border-up/50 bg-up/10" : "border-warm/50 bg-warm/10"}`} role="group" aria-label="Plan check">
            <p className="flex items-center gap-1.5 font-semibold text-heading">
              <span aria-hidden className={match ? "text-up" : "text-warm"}>{match ? "✓" : "!"}</span>
              Plan check
              <span className={`ml-auto font-semibold ${match ? "text-up" : "text-warm"}`}>{match ? `Matches (${gap})` : `${gap} ${plan.status === "short" ? "short of" : "over"} the revenue goal`}</span>
            </p>
            <p className="mt-0.5 text-muted">
              <Amount value={plan.customers} unit="count" className="text-ink" /> customer locations × <Amount value={plan.perCustomer} unit="usd" className="text-ink" /> ={" "}
              <Amount value={plan.product} unit="usd" className="font-semibold text-ink" /> against the total revenue goal of{" "}
              <Amount value={plan.revenue} unit="usd" className="font-semibold text-ink" />. Green within {PLAN_CHECK_TOLERANCE * 100}%.
            </p>
          </div>
        );
      })}
    </div>
  );
}
