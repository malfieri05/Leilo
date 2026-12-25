"use client";

import { useState } from "react";
import { addGoalAction, orderGoalsAction, saveGoalAction } from "@/app/(dashboard)/goals/actions";
import { DragHandle, InlineNumber, InlineText, useGoalEditor } from "@/components/goals/goal-editing";
import { CheckButton, type Frame, type GoalItem } from "@/components/goals/goal-tables";
import { movedBefore } from "@/lib/goals/edit";
import { exactGoalNumber, GOAL_TYPE_LABELS, GOAL_TYPES, type GoalSection } from "@/lib/goals/model";

/** A section's goals in edit mode, in one list that can be reordered. Rows can be dragged in from another section. */
export function GoalEditList({ section, items, frame }: { section: GoalSection; items: GoalItem[]; frame: Frame }) {
  const { run, dragged, setDragged, openGoal } = useGoalEditor();
  const [over, setOver] = useState<string | null>(null);
  const ids = items.map((item) => item.goal.id);
  const accepts = dragged?.kind === "goal";

  const drop = (beforeId: string | null) => {
    setOver(null);
    if (dragged?.kind !== "goal") return;
    const { id, from } = dragged;
    setDragged(null);
    if (id === beforeId) return;
    const order = movedBefore(ids, id, beforeId);
    if (from === section.id && order.join() === ids.join()) return;
    void run(() => orderGoalsAction(section.id, order, id, from));
  };
  const step = (id: string, by: -1 | 1) => {
    const at = ids.indexOf(id);
    const to = at + by;
    if (to < 0 || to >= ids.length) return;
    const order = [...ids];
    [order[at], order[to]] = [order[to], order[at]];
    void run(() => orderGoalsAction(section.id, order, id, section.id));
  };

  return (
    <div
      onDragOver={(event) => {
        if (!accepts) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
      }}
      onDrop={(event) => {
        if (!accepts) return;
        event.preventDefault();
        event.stopPropagation();
        drop(over);
      }}
    >
      {items.some((item) => isNumber(item)) ? (
        <div className="flex gap-2 pl-6 pr-7 text-[10px] @max-[30rem]:hidden font-semibold uppercase text-muted" aria-hidden>
          <span className="min-w-0 flex-1">Goal and notes</span>
          <span className="w-[6.75rem] text-right">{frame.year - 1}</span>
          <span className="w-[6.75rem] text-right">{frame.year} goal</span>
        </div>
      ) : null}
      <ul>
        {items.map(({ goal, result }) => {
          const number = isNumber({ goal, result });
          return (
            <li
              key={goal.id}
              data-drag-row
              className={`border-t py-1.5 first:border-t-0 ${accepts && over === goal.id ? "border-t-2 !border-sky first:!border-t-2" : "border-line"} ${dragged?.kind === "goal" && dragged.id === goal.id ? "opacity-40" : ""}`}
              onDragEnter={() => accepts && setOver(goal.id)}
            >
              <div className="flex items-start gap-2 @max-[30rem]:flex-wrap">
                <DragHandle label={goal.name} onStart={() => setDragged({ kind: "goal", id: goal.id, from: section.id })} onEnd={() => setDragged(null)} onStep={(by) => step(goal.id, by)} />
                {goal.type === "checkbox" ? <CheckButton goal={goal} /> : null}
                <div className="min-w-0 flex-1 space-y-1">
                  <InlineText value={goal.name} label={`Name of ${goal.name}`} required className="font-semibold" onSave={(name) => run(() => saveGoalAction(goal.id, { name }))} />
                  <InlineText value={goal.notes} label={`Notes on ${goal.name}`} placeholder="Notes" className="!text-xs" onSave={(notes) => run(() => saveGoalAction(goal.id, { notes }))} />
                  {goal.type === "status" ? (
                    <InlineText value={goal.statusText} label={`Status of ${goal.name}`} placeholder="Status" className="!text-xs" onSave={(statusText) => run(() => saveGoalAction(goal.id, { statusText }))} />
                  ) : null}
                </div>
                {number ? (
                  <div className="flex shrink-0 gap-2 @max-[30rem]:order-last @max-[30rem]:basis-full @max-[30rem]:pl-6 @max-[30rem]:pr-7">
                    <span className="hidden self-center text-[10px] font-semibold text-muted @max-[30rem]:block">{frame.year - 1}</span>
                    <InlineNumber
                      className="w-[6.75rem] @max-[30rem]:min-w-0 @max-[30rem]:flex-1"
                      value={goal.baseline}
                      unit={goal.unit}
                      label={`${frame.year - 1} baseline of ${goal.name}`}
                      placeholder={exactRounded(result.baseline, goal.unit) || "None"}
                      onSave={({ value }) => run(() => saveGoalAction(goal.id, { baseline: value }))}
                    />
                    <span className="hidden self-center text-[10px] font-semibold text-muted @max-[30rem]:block">Goal</span>
                    <InlineNumber
                      className="w-[6.75rem] @max-[30rem]:min-w-0 @max-[30rem]:flex-1"
                      value={goal.goalValue}
                      growth={goal.goalGrowth}
                      unit={goal.unit}
                      allowGrowth
                      label={`${frame.year} goal for ${goal.name}`}
                      placeholder="None"
                      onSave={({ value, growth }) => run(() => saveGoalAction(goal.id, { goalValue: value, goalGrowth: growth }))}
                    />
                  </div>
                ) : null}
                <button type="button" className="flex h-6 w-5 shrink-0 items-center justify-center text-base leading-none text-muted hover:text-heading" aria-label={`All settings for ${goal.name}`} title="All settings" onClick={() => openGoal(goal.id, section.id)}>
                  ⋯
                </button>
              </div>
              {section.layout === "quarters" && number ? <QuarterInputs item={{ goal, result }} /> : null}
            </li>
          );
        })}
      </ul>
      {accepts ? (
        <div className={`mt-1 rounded border border-dashed py-1 text-center text-xs text-muted ${over === null ? "border-sky" : "border-line"}`} onDragEnter={() => setOver(null)}>
          Drop here to put it last
        </div>
      ) : null}
      <AddGoal section={section} />
    </div>
  );
}

const isNumber = ({ goal }: GoalItem) => goal.type === "auto" || goal.type === "manual";
/** ARK's own baseline, shown grey in the box until someone types over it. */
const exactRounded = (value: number | null, unit: GoalItem["goal"]["unit"]) => exactGoalNumber(value != null && unit === "usd" ? Math.round(value) : value, unit);

export function QuarterInputs({ item: { goal } }: { item: GoalItem }) {
  const { run } = useGoalEditor();
  const targets = goal.quarterTargets;
  return (
    <div className="mt-1 grid grid-cols-4 gap-2 pl-6 pr-7">
      {[0, 1, 2, 3].map((index) => (
        <label key={index} className="text-[10px] font-semibold text-muted">
          Q{index + 1}
          <InlineNumber
            value={targets?.[index] ?? null}
            unit={goal.unit}
            label={`Q${index + 1} target for ${goal.name}`}
            placeholder="–"
            onSave={({ value }) => {
              const next = (targets ?? [0, 0, 0, 0]).map((target, at) => (at === index ? (value ?? 0) : target));
              // All blank or zero means the goal has no quarterly targets.
              return run(() => saveGoalAction(goal.id, { quarterTargets: next.some((target) => target > 0) ? next : null }));
            }}
          />
        </label>
      ))}
    </div>
  );
}

function AddGoal({ section }: { section: GoalSection }) {
  const { run, openGoal } = useGoalEditor();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof GOAL_TYPES)[number]>("checkbox");
  if (!open) {
    return (
      <button type="button" className="mt-1.5 text-xs font-semibold text-link hover:underline" onClick={() => setOpen(true)}>
        + Add goal
      </button>
    );
  }
  return (
    <form
      className="mt-1.5 flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim()) return;
        let added: string | undefined;
        const saved = await run(async () => {
          const result = await addGoalAction(section.id, name, type);
          added = result.id;
          return result;
        });
        if (!saved) return;
        setName("");
        setOpen(false);
        // Number goals need a metric, a unit or a target next.
        if (added && (type === "auto" || type === "manual")) openGoal(added, section.id);
      }}
    >
      <input autoFocus aria-label="Name of the new goal" placeholder="New goal" value={name} onChange={(event) => setName(event.target.value)} className="field !min-h-0 min-w-40 flex-1 !py-1 text-sm" maxLength={160} />
      <select aria-label="Type of the new goal" value={type} onChange={(event) => setType(event.target.value as typeof type)} className="field !min-h-0 w-auto !py-1 text-sm">
        {GOAL_TYPES.map((id) => (
          <option key={id} value={id}>
            {GOAL_TYPE_LABELS[id]}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn-primary btn-sm">Add</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}
