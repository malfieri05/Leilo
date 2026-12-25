"use client";

import { Amount, PaceChip, SumCheckLine } from "@/components/goals/goal-parts";
import type { Frame, GoalItem } from "@/components/goals/goal-tables";
import { InfoTip } from "@/components/info-tip";
import { formatGrowth } from "@/lib/goals/model";

/** Quarterly targets by goal: what was sold against the target, and against the same quarter last year. */
export function QuartersTable({ items, frame }: { items: GoalItem[]; frame: Frame }) {
  const rows = items.filter((item) => item.result.quarters);
  if (!rows.length) return null;
  const off = rows.flatMap(({ goal, result }) => result.checks.filter((check) => check.label === "Quarterly targets" && check.status !== "match").map((check) => ({ goal, check })));
  return (
    <div className="relative overflow-x-auto">
      <table className="goal-table data-table w-full text-sm">
        <thead>
          <tr>
            <th scope="col">
              <span className="inline-flex items-center gap-1">
                {frame.year}
                <InfoTip
                  title="Quarterly targets"
                  ariaLabel="How quarterly targets are measured"
                  text={`Revenue in each quarter against its target. A running quarter's pace compares it with the share of days passed. The % is growth on the same quarter of ${frame.year - 1}, to the same date while the quarter runs.`}
                />
              </span>
            </th>
            {[1, 2, 3, 4].map((quarter) => (
              <th key={quarter} scope="col" className="num">
                Q{quarter}
                <span className="block text-[10px] font-medium normal-case tracking-normal">sold of target</span>
              </th>
            ))}
            <th scope="col" className="num">Year</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ goal, result }) => (
            <tr key={goal.id}>
              <td className="font-semibold text-heading">{goal.name}</td>
              {result.quarters!.map((quarter, index) => (
                <td key={index} className="num whitespace-nowrap">
                  <Amount value={quarter.now} unit={goal.unit} /> <span className="text-muted">of</span>{" "}
                  <Amount value={quarter.target} unit={goal.unit} className="font-semibold text-heading" />
                  <span className="mt-0.5 flex items-center justify-end gap-1.5 text-[11px] text-muted">
                    {quarter.now == null ? (
                      <span>
                        {frame.year - 1}: <Amount value={quarter.last} unit={goal.unit} />
                      </span>
                    ) : (
                      <>
                        {quarter.growth != null ? <span title={`Against the same dates of ${frame.year - 1}`}>{formatGrowth(quarter.growth)}</span> : null}
                        {quarter.status ? <PaceChip result={{ status: quarter.status, expected: null, now: quarter.now }} unit={goal.unit} /> : null}
                      </>
                    )}
                  </span>
                </td>
              ))}
              <td className="num !pr-0 whitespace-nowrap">
                <Amount value={result.now} unit={goal.unit} /> <span className="text-muted">of</span>{" "}
                <Amount value={result.goal} unit={goal.unit} className="font-semibold text-heading" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
        {off.length ? (
          off.map(({ goal, check }) => <SumCheckLine key={goal.id} check={check} prefix={goal.name} />)
        ) : (
          <p className="text-xs text-up">
            <span aria-hidden>✓ </span>Every row&apos;s quarterly targets add up to its {frame.year} goal
          </p>
        )}
      </div>
    </div>
  );
}
