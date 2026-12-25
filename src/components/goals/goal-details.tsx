"use client";

import { useEffect, useState, type ReactNode } from "react";
import { addEntryAction, goalLogAction, linkGoalAction, orderGoalsAction, parentGoalAction, removeEntryAction, saveGoalAction, shelveGoalAction } from "@/app/(dashboard)/goals/actions";
import { ConfirmButton, GoalDialog, InlineNumber, InlineText, useGoalEditor } from "@/components/goals/goal-editing";
import { QuarterInputs } from "@/components/goals/goal-edit-list";
import { shortDate } from "@/components/goals/goal-parts";
import { DoneBox, type Frame } from "@/components/goals/goal-tables";
import type { GoalResult } from "@/lib/goals/evaluate";
import {
  exactGoalNumber,
  GOAL_TYPE_LABELS,
  GOAL_TYPES,
  GOAL_UNIT_LABELS,
  GOAL_UNITS,
  GOAL_VIEW_LABELS,
  GOAL_VIEWS,
  parseGoalInput,
  TERRITORY_TAG_LABELS,
  TERRITORY_TAGS,
  type Goal,
  type GoalLogEntry,
  type GoalPlan,
  type GoalType,
  type GoalUnit,
  type TerritoryTag,
} from "@/lib/goals/model";

export type MetricChoices = {
  metrics: { id: string; label: string; group: string }[];
  distributors: { id: string; name: string; state: string | null }[];
};

const STATES = "AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY".split(" ");
const SELECT = "field !min-h-0 w-full !py-1 text-sm";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-3 py-1.5">
      <span className="pt-1 text-xs font-semibold text-muted">{label}</span>
      <div className="min-w-0">
        {children}
        {hint ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

/** Everything about one goal. Each field saves as it is changed. */
export function GoalDetails({
  goal,
  result,
  sectionId,
  plan,
  choices,
  frame,
  today,
  onClose,
}: {
  goal: Goal;
  result: GoalResult;
  /** The section it was opened from, for moving up and down. */
  sectionId: string | null;
  plan: GoalPlan;
  choices: MetricChoices;
  frame: Frame;
  today: string;
  onClose: () => void;
}) {
  const { run, busy } = useGoalEditor();
  const save = (patch: Parameters<typeof saveGoalAction>[1]) => run(() => saveGoalAction(goal.id, patch));
  const number = goal.type === "auto" || goal.type === "manual";
  const order = plan.placements.filter((row) => row.sectionId === sectionId && !plan.goals.find((item) => item.id === row.goalId)?.archived).map((row) => row.goalId);
  const at = order.indexOf(goal.id);
  const move = (by: -1 | 1) => {
    const next = [...order];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    void run(() => orderGoalsAction(sectionId!, next, goal.id, sectionId!));
  };
  return (
    <GoalDialog title={goal.name} onClose={onClose}>
      <div className="divide-y divide-line">
        <div className="pb-2">
          <Row label="Name">
            <InlineText value={goal.name} label="Name" required onSave={(name) => save({ name })} />
          </Row>
          <Row label="Type">
            <select aria-label="Type" className={SELECT} value={goal.type} disabled={busy} onChange={(event) => void save({ type: event.target.value as GoalType })}>
              {GOAL_TYPES.map((type) => (
                <option key={type} value={type}>{GOAL_TYPE_LABELS[type]}</option>
              ))}
            </select>
          </Row>
          {goal.type === "auto" ? <MetricField goal={goal} choices={choices} save={save} busy={busy} /> : null}
          {number && !(goal.type === "auto" && goal.metric) ? (
            <Row label="Unit">
              <select aria-label="Unit" className={SELECT} value={goal.unit} disabled={busy} onChange={(event) => void save({ unit: event.target.value as GoalUnit })}>
                {GOAL_UNITS.map((unit) => (
                  <option key={unit} value={unit}>{GOAL_UNIT_LABELS[unit]}</option>
                ))}
              </select>
            </Row>
          ) : null}
          {goal.type === "checkbox" ? (
            <Row label="Done">
              <span className="flex items-center gap-3">
                <button type="button" className="flex items-center gap-2 text-sm text-ink" disabled={busy} onClick={() => void save({ done: !goal.done })}>
                  <DoneBox done={goal.done} />
                  {goal.done ? "Done" : "Not done"}
                </button>
                {goal.done ? (
                  <input type="date" aria-label="Done date" className="field !min-h-0 w-auto !py-0.5 text-sm" value={goal.doneOn ?? ""} disabled={busy} onChange={(event) => event.target.value && void save({ doneOn: event.target.value })} />
                ) : null}
              </span>
            </Row>
          ) : null}
          {goal.type === "status" ? (
            <Row label="Status">
              <InlineText value={goal.statusText} label="Status" onSave={(statusText) => save({ statusText })} />
            </Row>
          ) : null}
        </div>

        {number ? (
          <div className="py-2">
            <Row
              label={`${frame.year - 1} baseline`}
              hint={goal.type === "auto" ? `Blank uses ARK's own number${goal.baseline == null && result.baseline != null ? ` (${exactGoalNumber(result.baseline, goal.unit)})` : result.arkBaseline != null ? ` (${exactGoalNumber(result.arkBaseline, goal.unit)})` : ""}.` : `Blank uses the last entry dated ${frame.year - 1}.`}
            >
              <InlineNumber value={goal.baseline} unit={goal.unit} label={`${frame.year - 1} baseline`} onSave={({ value }) => save({ baseline: value })} />
            </Row>
            <Row label={`${frame.year} goal`} hint="A number, or growth on the baseline such as +20%.">
              <InlineNumber value={goal.goalValue} growth={goal.goalGrowth} unit={goal.unit} allowGrowth label={`${frame.year} goal`} onSave={({ value, growth }) => save({ goalValue: value, goalGrowth: growth })} />
            </Row>
            {goal.unit === "usd" ? (
              <Row label="Quarterly targets" hint="Optional. Pace follows them instead of the ramp.">
                <div className="-ml-6 -mr-7">
                  <QuarterInputs item={{ goal, result }} />
                </div>
              </Row>
            ) : null}
            <Row label="Direction">
              <label className="flex items-center gap-2 pt-0.5 text-sm text-ink">
                <input type="checkbox" checked={goal.lowerIsBetter} disabled={busy} onChange={(event) => void save({ lowerIsBetter: event.target.checked })} />
                Lower is better
              </label>
            </Row>
          </div>
        ) : null}

        {goal.type === "manual" ? (
          <div className="py-3">
            <EntryHistory goal={goal} plan={plan} today={today} />
          </div>
        ) : null}

        <div className="py-2">
          <Row label="Territory" hint="A tag. Use Shown in to add the goal to a view.">
            <select aria-label="Territory" className={SELECT} value={goal.territory ?? ""} disabled={busy} onChange={(event) => void save({ territory: (event.target.value || null) as TerritoryTag | null })}>
              <option value="">None</option>
              {TERRITORY_TAGS.map((tag) => (
                <option key={tag} value={tag}>{TERRITORY_TAG_LABELS[tag]}</option>
              ))}
            </select>
          </Row>
          <Row label="Owner">
            <InlineText value={goal.owner} label="Owner" onSave={(owner) => save({ owner })} />
          </Row>
          <Row label="Notes">
            <InlineText value={goal.notes} label="Notes" rows={2} onSave={(notes) => save({ notes })} />
          </Row>
          <Row label="Tooltip" hint={goal.type === "auto" && goal.metric ? "Blank uses the text shown in grey, which explains the metric." : undefined}>
            <InlineText value={goal.info} label="Tooltip text" rows={4} placeholder={goal.info ? undefined : result.info.split("\n\n")[0]} onSave={(info) => save({ info })} />
          </Row>
        </div>

        <div className="py-2">
          <Placements goal={goal} plan={plan} />
          {number && goal.unit !== "pct" ? <Parents goal={goal} plan={plan} /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-3">
          {at >= 0 && !goal.archived ? (
            <>
              <button type="button" className="text-xs font-semibold text-muted hover:text-heading disabled:opacity-40" disabled={busy || at === 0} onClick={() => move(-1)}>Move up</button>
              <button type="button" className="text-xs font-semibold text-muted hover:text-heading disabled:opacity-40" disabled={busy || at === order.length - 1} onClick={() => move(1)}>Move down</button>
            </>
          ) : null}
          <button
            type="button"
            className="ml-auto text-xs font-semibold text-muted hover:text-heading"
            disabled={busy}
            onClick={async () => {
              if (await run(() => shelveGoalAction(goal.id, goal.archived ? "active" : "archived"))) onClose();
            }}
          >
            {goal.archived ? "Restore" : "Archive"}
          </button>
          <ConfirmButton
            label="Delete"
            question="Delete it from every view?"
            onConfirm={async () => {
              if (await run(() => shelveGoalAction(goal.id, "deleted"))) onClose();
            }}
          />
        </div>
      </div>
    </GoalDialog>
  );
}

function MetricField({ goal, choices, save, busy }: { goal: Goal; choices: MetricChoices; save: (patch: { metric: string | null }) => Promise<boolean>; busy: boolean }) {
  const metric = goal.metric ?? "";
  const companies = /^dsd:/.test(metric) ? metric.slice(4).split(",") : [];
  const groups = [...new Set(choices.metrics.map((item) => item.group))];
  const name = (id: string) => choices.distributors.find((item) => item.id === id)?.name ?? id;
  return (
    <Row label="ARK metric" hint="The number ARK fills in. It sets the unit too.">
      {companies.length > 1 ? (
        <ul className="mb-1 space-y-0.5 text-sm text-ink">
          {companies.map((id) => (
            <li key={id} className="flex justify-between gap-2">
              {name(id)}
              <button type="button" disabled={busy} className="text-xs font-semibold text-muted hover:text-hibiscus" onClick={() => void save({ metric: `dsd:${companies.filter((other) => other !== id).join(",")}` })}>Remove</button>
            </li>
          ))}
        </ul>
      ) : (
        <select aria-label="ARK metric" className={SELECT} value={metric} disabled={busy} onChange={(event) => void save({ metric: event.target.value || null })}>
          <option value="">None yet</option>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {choices.metrics.filter((item) => item.group === group).map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </optgroup>
          ))}
          <optgroup label="DSD shipped to a state, any distributor">
            {STATES.map((state) => (
              <option key={state} value={`dsd-state:${state}`}>{state}</option>
            ))}
          </optgroup>
          <optgroup label="One DSD distributor">
            {choices.distributors.map((item) => (
              <option key={item.id} value={`dsd:${item.id}`}>{item.name}{item.state ? ` (${item.state})` : ""}</option>
            ))}
          </optgroup>
        </select>
      )}
      {companies.length ? (
        <select aria-label="Add another distributor" className={`${SELECT} mt-1`} value="" disabled={busy} onChange={(event) => event.target.value && void save({ metric: `dsd:${[...companies, event.target.value].join(",")}` })}>
          <option value="">Add another distributor to this goal</option>
          {choices.distributors.filter((item) => !companies.includes(item.id)).map((item) => (
            <option key={item.id} value={item.id}>{item.name}{item.state ? ` (${item.state})` : ""}</option>
          ))}
        </select>
      ) : null}
    </Row>
  );
}

function Placements({ goal, plan }: { goal: Goal; plan: GoalPlan }) {
  const { run, busy } = useGoalEditor();
  const title = (id: string) => {
    const section = plan.sections.find((item) => item.id === id);
    const parent = plan.sections.find((item) => item.id === section?.parentId);
    return section ? `${GOAL_VIEW_LABELS[section.view]} › ${parent ? `${parent.title} › ` : ""}${section.title}` : "";
  };
  const shown = plan.placements.filter((row) => row.goalId === goal.id).map((row) => row.sectionId);
  return (
    <Row label="Shown in" hint="The same goal everywhere: a change in one place shows in all of them.">
      <ul className="space-y-0.5 text-sm text-ink">
        {shown.map((id) => (
          <li key={id} className="flex justify-between gap-2">
            {title(id)}
            {shown.length > 1 ? (
              <button type="button" disabled={busy} className="shrink-0 text-xs font-semibold text-muted hover:text-hibiscus" onClick={() => void run(() => linkGoalAction(goal.id, id, false))}>Remove</button>
            ) : null}
          </li>
        ))}
      </ul>
      <select aria-label="Show in another section" className={`${SELECT} mt-1`} value="" disabled={busy} onChange={(event) => event.target.value && void run(() => linkGoalAction(goal.id, event.target.value, true))}>
        <option value="">Show in another section</option>
        {GOAL_VIEWS.map((view) => (
          <optgroup key={view} label={GOAL_VIEW_LABELS[view]}>
            {plan.sections.filter((item) => item.view === view && !item.archived && !shown.includes(item.id)).map((item) => (
              <option key={item.id} value={item.id}>{title(item.id).replace(/^[^›]+› /, "")}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </Row>
  );
}

function Parents({ goal, plan }: { goal: Goal; plan: GoalPlan }) {
  const { run, busy } = useGoalEditor();
  const [parent, setParent] = useState("");
  const [grouping, setGrouping] = useState("");
  const links = plan.parents.filter((link) => link.goalId === goal.id);
  const name = (id: string) => plan.goals.find((item) => item.id === id)?.name ?? "";
  const options = plan.goals.filter((item) => (item.type === "auto" || item.type === "manual") && item.unit === goal.unit && item.id !== goal.id && !item.archived && !links.some((link) => link.parentId === item.id));
  const known = [...new Set(plan.parents.filter((link) => link.parentId === parent).map((link) => link.grouping))];
  return (
    <Row label="Counts toward" hint="For the sum check. Goals in the same set are added up against the parent's goal.">
      <ul className="space-y-0.5 text-sm text-ink">
        {links.map((link) => (
          <li key={link.parentId} className="flex justify-between gap-2">
            {name(link.parentId)} ({link.grouping})
            <button type="button" disabled={busy} className="shrink-0 text-xs font-semibold text-muted hover:text-hibiscus" onClick={() => void run(() => parentGoalAction(goal.id, link.parentId, null))}>Remove</button>
          </li>
        ))}
      </ul>
      <form
        className="mt-1 flex flex-wrap gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (parent && grouping.trim() && (await run(() => parentGoalAction(goal.id, parent, grouping)))) {
            setParent("");
            setGrouping("");
          }
        }}
      >
        <select aria-label="Parent goal" className={`${SELECT} min-w-40 flex-1`} value={parent} onChange={(event) => setParent(event.target.value)}>
          <option value="">Add a parent goal</option>
          {[...options].sort((a, b) => a.name.localeCompare(b.name)).map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </select>
        {parent ? (
          <>
            <input aria-label="Set name" list="goal-groupings" placeholder="Set, such as Territories" className="field !min-h-0 min-w-32 flex-1 !py-1 text-sm" value={grouping} maxLength={60} onChange={(event) => setGrouping(event.target.value)} />
            <datalist id="goal-groupings">
              {known.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
            <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !grouping.trim()}>Add</button>
          </>
        ) : null}
      </form>
    </Row>
  );
}

/** A manual goal's typed-in numbers. Everyone can read them; editors can add and remove. */
export function EntryHistory({ goal, plan, today }: { goal: Goal; plan: GoalPlan; today: string }) {
  const { canEdit, run, busy } = useGoalEditor();
  const [value, setValue] = useState("");
  const [on, setOn] = useState(today);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState(false);
  const entries = plan.entries.filter((entry) => entry.goalId === goal.id);
  return (
    <div>
      {canEdit ? (
        <form
          className="mb-3 flex flex-wrap items-start gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const parsed = parseGoalInput(value, goal.unit);
            if (parsed.kind !== "value") return setBad(true);
            setBad(false);
            if (await run(() => addEntryAction(goal.id, parsed.value, on, note))) {
              setValue("");
              setNote("");
            }
          }}
        >
          <span className="w-24">
            <input aria-label="Value" placeholder={goal.unit === "pct" ? "12.5%" : goal.unit === "usd" ? "$50,000" : "120"} aria-invalid={bad} className={`field !min-h-0 w-full !py-1 text-sm ${bad ? "!border-hibiscus" : ""}`} value={value} onChange={(event) => setValue(event.target.value)} />
            {bad ? <span role="alert" className="text-[11px] text-hibiscus">Not a number</span> : null}
          </span>
          <input type="date" aria-label="As of" max={today} required className="field !min-h-0 w-auto !py-1 text-sm" value={on} onChange={(event) => setOn(event.target.value)} />
          <input aria-label="Note" placeholder="Note" maxLength={300} className="field !min-h-0 min-w-24 flex-1 !py-1 text-sm" value={note} onChange={(event) => setNote(event.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !value.trim()}>Add entry</button>
        </form>
      ) : null}
      {entries.length ? (
        <table className="goal-table data-table w-full text-sm">
          <thead>
            <tr>
              <th scope="col">As of</th>
              <th scope="col" className="num">Value</th>
              <th scope="col">Added by</th>
              <th scope="col"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap">{shortDate(entry.on, true)}</td>
                <td className="num font-semibold text-heading">{exactGoalNumber(entry.value, goal.unit)}</td>
                <td className="text-xs text-muted">
                  {entry.by}
                  {entry.note ? <span className="block text-ink">{entry.note}</span> : null}
                </td>
                <td className="num !pr-0">
                  {canEdit ? <ConfirmButton label="Remove" question="Remove it?" onConfirm={() => void run(() => removeEntryAction(entry.id))} /> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-xs text-muted">No entries yet.</p>
      )}
    </div>
  );
}

/** Every edit, newest first. */
export function ChangeLog({ onClose, stamp }: { onClose: () => void; stamp: number }) {
  const [log, setLog] = useState<{ rows: GoalLogEntry[] } | { message: string } | null>(null);
  useEffect(() => {
    let live = true;
    goalLogAction()
      .then((result) => live && setLog(result.ok ? { rows: result.rows } : { message: result.message }))
      .catch(() => live && setLog({ message: "Could not load the changes." }));
    return () => {
      live = false;
    };
  }, [stamp]);
  return (
    <GoalDialog title="Changes to goals" onClose={onClose}>
      {!log ? <p className="text-sm text-muted">Loading.</p> : "message" in log ? <p className="text-sm text-hibiscus">{log.message}</p> : null}
      {log && "rows" in log ? (
        log.rows.length ? (
          <ul className="divide-y divide-line text-sm">
            {log.rows.map((row) => (
              <li key={row.id} className="py-2">
                <p className={row.undone ? "text-muted line-through" : "text-heading"}>{row.summary}</p>
                <p className="text-xs text-muted">
                  {row.actor} · {new Date(row.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                  {row.undone ? " · undone" : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No changes yet. The last 100 show here.</p>
        )
      ) : null}
    </GoalDialog>
  );
}
