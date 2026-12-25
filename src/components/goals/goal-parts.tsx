"use client";

import { InfoTip } from "@/components/info-tip";
import type { GoalResult, SumCheck } from "@/lib/goals/evaluate";
import { exactGoalNumber, formatGoalNumber, type Goal, type GoalUnit, type TerritoryTag } from "@/lib/goals/model";
import type { PaceStatus } from "@/lib/goals/pace";

/** Small pieces shared by the goal tiles, tables and checklists. */

const PACE: Record<PaceStatus, { label: string; badge: string; bar: string }> = {
  ahead: { label: "Ahead", badge: "badge-good", bar: "var(--positive)" },
  on: { label: "On pace", badge: "badge-info", bar: "var(--sky)" },
  behind: { label: "Behind", badge: "badge-bad", bar: "var(--negative)" },
};

export function PaceChip({ result, unit }: { result: Pick<GoalResult, "status" | "expected" | "now">; unit: GoalUnit }) {
  if (result.status === "not-started") return <span className="whitespace-nowrap text-xs text-muted">Starts Jan 1</span>;
  if (!result.status) return <span className="text-xs text-muted">–</span>;
  const pace = PACE[result.status];
  const detail = result.expected != null && result.now != null ? `${exactGoalNumber(result.now, unit)} against ${exactGoalNumber(result.expected, unit)} expected by now` : undefined;
  return (
    <span className={`badge ${pace.badge} whitespace-nowrap !px-2 !py-0.5 text-[11px]`} title={detail}>
      {pace.label}
    </span>
  );
}

/** Share of the goal reached, with a tick where the goal's pace says it should be. */
export function ProgressBar({ result, unit }: { result: GoalResult; unit: GoalUnit }) {
  const share = result.progress;
  const expected = result.expected != null && result.goal ? result.expected / result.goal : null;
  const pace = result.status && result.status !== "not-started" ? PACE[result.status].bar : "var(--sky)";
  return (
    <span className="flex min-w-0 items-center gap-2" title={expected != null ? `Expected by now: ${exactGoalNumber(result.expected, unit)}` : undefined}>
      <span className="relative h-1.5 min-w-8 flex-1 rounded-full bg-cream" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, share ?? 0) * 100}%`, background: pace }} />
        {expected != null && expected > 0 && expected < 1 ? <span className="absolute -inset-y-0.5 w-0.5 bg-heading" style={{ left: `${expected * 100}%` }} /> : null}
      </span>
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted">{share == null ? "–" : `${Math.round(share * 100)}%`}</span>
    </span>
  );
}

export function GoalInfo({ goal, result }: { goal: Goal; result: GoalResult }) {
  const [text, ...rest] = result.info.split("\n\n");
  if (!text) return null;
  const notes = [
    result.baselineNote,
    result.arkBaseline != null ? `The 2026 number was typed in. ARK's own is ${exactGoalNumber(result.arkBaseline, goal.unit)}.` : null,
    ...rest,
  ].filter(Boolean);
  return (
    <InfoTip text={text} title={goal.name} ariaLabel={`How ${goal.name} is calculated`}>
      {notes.length ? notes.map((note) => <span key={note} className="mt-1.5 block first:mt-0">{note}</span>) : undefined}
    </InfoTip>
  );
}

const TAGS: Record<TerritoryTag, { short: string; label: string }> = {
  national: { short: "US", label: "National" },
  nationwide: { short: "NW", label: "Nationwide: also on the Nationwide view" },
  southeast: { short: "SE", label: "Southeast: also on the Southeast view" },
  california: { short: "CA", label: "California: also on the California view" },
};

export function TerritoryChip({ territory }: { territory: TerritoryTag | null }) {
  if (!territory) return null;
  return (
    <span className="badge badge-neutral shrink-0 !px-1.5 !py-0 text-[10px]" title={TAGS[territory].label}>
      {TAGS[territory].short}
    </span>
  );
}

/** "Channels match $6.00M", or how far off the parts are. */
export function SumCheckLine({ check, prefix }: { check: SumCheck; prefix?: string }) {
  const empty = check.status !== "match" && check.sum === 0;
  const tone = empty ? "text-muted" : check.status === "match" ? "text-up" : "text-warm";
  return (
    <p className={`flex items-baseline gap-1.5 text-xs ${tone}`}>
      <span aria-hidden>{empty ? "○" : check.status === "match" ? "✓" : "!"}</span>
      <span>
        {prefix ? <span className="text-muted">{prefix}: </span> : null}
        {check.text}
      </span>
    </p>
  );
}

/** A mark on a goal whose parts are listed somewhere else. */
export function SumCheckMark({ checks }: { checks: SumCheck[] }) {
  if (!checks.length) return null;
  const off = checks.filter((check) => check.status !== "match" && check.sum !== 0);
  const text = checks.map((check) => check.text).join("\n");
  if (checks.every((check) => check.status !== "match" && check.sum === 0)) return null;
  return (
    <span className={`shrink-0 text-xs font-semibold ${off.length ? "text-warm" : "text-up"}`} title={text}>
      <span aria-hidden>{off.length ? "!" : "✓"}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

export function Amount({ value, unit, className = "" }: { value: number | null; unit: GoalUnit; className?: string }) {
  return (
    <span className={`tabular-nums ${className}`} title={value == null ? undefined : exactGoalNumber(value, unit)}>
      {formatGoalNumber(value, unit)}
    </span>
  );
}

export function shortDate(day: string, withYear = false) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: withYear ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
