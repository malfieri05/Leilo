"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { GOAL_YEAR } from "@/config/goals";
import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { mayEditGoals } from "@/lib/goals/access";
import { cleanText, EditError, entryInput, goalPatch, makesLoop, type GoalPatch } from "@/lib/goals/edit";
import { metricOption } from "@/lib/goals/metrics";
import { exactGoalNumber, GOAL_TYPES, isGoalView, type Goal, type GoalLogEntry, type GoalPlan, type GoalSection, type GoalType } from "@/lib/goals/model";
import { editGoals, readGoalLog, saveGoalPrefs, undoChange, type Edit } from "@/lib/goals/store";
import { todayIso } from "@/lib/sources/sales-overview-model";

export type GoalActionResult = { ok: boolean; message: string; id?: string; logId?: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const metric = (id: string) => metricOption(id, { year: GOAL_YEAR, distributors: [] });

/** Remembers the signed-in person's own view and closed sections. */
export async function saveGoalPrefsAction(view: string, closed: string[]): Promise<void> {
  const user = await getSessionUser();
  const sql = getSql();
  if (!user || !sql || !isGoalView(view) || !Array.isArray(closed)) return;
  try {
    await ensureSchema();
    await saveGoalPrefs(sql, normalizedEmail(user.email), { view, closed: closed.filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 300) });
  } catch (error) {
    console.error("Goals: view not saved", error);
  }
}

type Change = { action: string; summary: string; edits: Edit[]; id?: string };

/** Editor check, then the change. A Server Action can be called by anyone signed in, so each one starts here. */
async function asEditor(work: (context: { sql: Sql; organizationId: string; actor: string }) => Promise<GoalActionResult>): Promise<GoalActionResult> {
  const actor = await mayEditGoals();
  if ("error" in actor) return { ok: false, message: actor.error };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    return await work({ sql, organizationId: await leiloOrganizationId(sql), actor: actor.email });
  } catch (error) {
    return { ok: false, message: error instanceof EditError ? error.message : publicError(error) };
  } finally {
    refresh();
  }
}

/** Works out a change from the goals as they are now, then saves and logs it in one go. */
function change(build: (plan: GoalPlan, context: { organizationId: string; actor: string }) => Change): Promise<GoalActionResult> {
  return asEditor(async ({ sql, organizationId, actor }) => {
    const { change: made, logId } = await editGoals(sql, organizationId, actor, (plan) => build(plan, { organizationId, actor }));
    return { ok: true, message: logId ? made.summary : "No change.", id: made.id, logId: logId ?? undefined };
  });
}

function goalIn(plan: GoalPlan, id: unknown): Goal {
  const goal = plan.goals.find((item) => item.id === id);
  if (!goal) throw new EditError("That goal was deleted. Reload the page.");
  return goal;
}
function sectionIn(plan: GoalPlan, id: unknown): GoalSection {
  const section = plan.sections.find((item) => item.id === id);
  if (!section) throw new EditError("That section was deleted. Reload the page.");
  return section;
}
const nextPosition = (rows: readonly { position: number }[]) => Math.max(-1, ...rows.map((row) => row.position)) + 1;

export async function saveGoalAction(id: string, patch: GoalPatch): Promise<GoalActionResult> {
  return change((plan) => {
    const goal = goalIn(plan, id);
    const { set, words } = goalPatch(patch, (metricId) => metric(metricId) != null);
    // A metric brings its own unit, so a percent is never shown as dollars.
    if (typeof set.metric === "string") set.unit = metric(set.metric)!.unit;
    if (set.done === true && !("done_on" in set)) set.done_on = todayIso();
    if (set.done === false) set.done_on = null;
    const summary =
      "done" in set
        ? `${goal.name}: marked ${set.done ? "done" : "not done"}`
        : typeof set.name === "string" && words.length === 1
          ? `Renamed "${goal.name}" to "${set.name}"`
          : words.length === 1 && words[0] === "goal"
            ? `${goal.name}: goal ${describe(goal, goal.goalValue, goal.goalGrowth)} → ${describe(goal, set.goal_value, set.goal_growth)}`
            : `${goal.name}: changed ${words.join(", ")}`;
    return { action: "goal", summary, edits: [{ table: "goals", key: { id: goal.id }, set }] };
  });
}

/** One quarter's target, put into the four saved now, so two quick edits do not overwrite each other. */
export async function saveQuarterAction(id: string, quarter: number, value: number | null): Promise<GoalActionResult> {
  return change((plan) => {
    const goal = goalIn(plan, id);
    if (![0, 1, 2, 3].includes(quarter)) throw new EditError("That quarter cannot be saved.");
    const next = [0, 1, 2, 3].map((index) => (index === quarter ? (value ?? 0) : (goal.quarterTargets?.[index] ?? 0)));
    // All blank or zero means the goal has no quarterly targets.
    const { set } = goalPatch({ quarterTargets: next.some((target) => target !== 0) ? next : null }, () => false);
    return {
      action: "goal",
      summary: `${goal.name}: Q${quarter + 1} target ${exactGoalNumber(goal.quarterTargets?.[quarter] ?? 0, goal.unit)} → ${exactGoalNumber(value ?? 0, goal.unit)}`,
      edits: [{ table: "goals", key: { id: goal.id }, set }],
    };
  });
}

function describe(goal: Goal, value: unknown, growth: unknown) {
  if (typeof value === "number") return exactGoalNumber(value, goal.unit);
  if (typeof growth === "number") return `${growth >= 0 ? "+" : ""}${Math.round(growth * 1000) / 10}% on the baseline`;
  return "blank";
}

export async function addGoalAction(sectionId: string, name: string, type: string): Promise<GoalActionResult> {
  return change((plan, { organizationId }) => {
    const section = sectionIn(plan, sectionId);
    if (!GOAL_TYPES.includes(type as GoalType)) throw new EditError("Pick one of the goal types.");
    const title = cleanText(name, 160);
    if (!title) throw new EditError("A goal needs a name.");
    const id = randomUUID();
    return {
      id,
      action: "goal",
      summary: `Added "${title}" to ${section.title}`,
      edits: [
        {
          table: "goals",
          key: { id },
          set: {
            organization_id: organizationId,
            name: title,
            type,
            unit: type === "checkbox" || type === "status" ? "count" : "usd",
            territory: section.view === "overall" ? null : section.view,
            lower_is_better: false,
            done: false,
            created_at: new Date().toISOString(),
          },
        },
        { table: "goal_placements", key: { goal_id: id, section_id: section.id }, set: { position: nextPosition(plan.placements.filter((row) => row.sectionId === section.id)) } },
      ],
    };
  });
}

/** Shows the goal in one more section, or takes it out of one. It is the same goal everywhere. */
export async function linkGoalAction(id: string, sectionId: string, on: boolean): Promise<GoalActionResult> {
  return change((plan) => {
    const goal = goalIn(plan, id);
    const section = sectionIn(plan, sectionId);
    const rows = plan.placements.filter((row) => row.goalId === goal.id);
    if (!on && rows.length <= 1) throw new EditError("This is the only place the goal shows. Archive or delete it instead.");
    const key = { goal_id: goal.id, section_id: section.id };
    if (on && rows.some((row) => row.sectionId === section.id)) return { action: "link", summary: "", edits: [] };
    return {
      action: "link",
      summary: on ? `${goal.name}: also shown in ${section.title}` : `${goal.name}: no longer shown in ${section.title}`,
      edits: [{ table: "goal_placements", key, set: on ? { position: nextPosition(plan.placements.filter((row) => row.sectionId === section.id)) } : null }],
    };
  });
}

/** Counts the goal toward another in sum checks. A blank grouping stops it. */
export async function parentGoalAction(id: string, parentId: string, grouping: string | null): Promise<GoalActionResult> {
  return change((plan) => {
    const goal = goalIn(plan, id);
    const parent = goalIn(plan, parentId);
    const label = cleanText(grouping, 60);
    const key = { goal_id: goal.id, parent_id: parent.id };
    if (!label) return { action: "parent", summary: `${goal.name}: no longer counts toward ${parent.name}`, edits: [{ table: "goal_parents", key, set: null }] };
    if (goal.unit !== parent.unit || goal.unit === "pct") throw new EditError("Only dollar goals add up to dollar goals, and counts to counts.");
    if (makesLoop(plan, goal.id, parent.id)) throw new EditError(`${parent.name} already counts toward this goal.`);
    return { action: "parent", summary: `${goal.name}: counts toward ${parent.name} (${label})`, edits: [{ table: "goal_parents", key, set: { grouping: label } }] };
  });
}

/** Saves a section's goals in the order given, moving one in from `fromSectionId` when it was dragged across. */
export async function orderGoalsAction(sectionId: string, goalIds: string[], moved: string, fromSectionId: string): Promise<GoalActionResult> {
  return change((plan) => {
    const section = sectionIn(plan, sectionId);
    const from = sectionIn(plan, fromSectionId);
    const goal = goalIn(plan, moved);
    const here = plan.placements.filter((row) => row.sectionId === section.id);
    if (!Array.isArray(goalIds)) throw new EditError("That order cannot be saved.");
    const across = from.id !== section.id;
    const order = [...new Set(goalIds.map(String))].filter((id) => id === goal.id || here.some((row) => row.goalId === id));
    // Goals the page did not list (archived, or added a moment ago) keep their place after the rest.
    order.push(...here.map((row) => row.goalId).filter((id) => !order.includes(id)));
    const edits: Edit[] = order.map((id, position) => ({ table: "goal_placements", key: { goal_id: id, section_id: section.id }, set: { position } }));
    if (across) edits.push({ table: "goal_placements", key: { goal_id: goal.id, section_id: from.id }, set: null });
    return { action: "order", summary: across ? `Moved "${goal.name}" from ${from.title} to ${section.title}` : `Moved "${goal.name}" within ${section.title}`, edits };
  });
}

export async function orderSectionsAction(sectionIds: string[], moved: string): Promise<GoalActionResult> {
  return change((plan) => {
    const section = sectionIn(plan, moved);
    const siblings = plan.sections.filter((item) => item.view === section.view && item.parentId === section.parentId).map((item) => item.id);
    if (!Array.isArray(sectionIds)) throw new EditError("That order cannot be saved.");
    const order = [...new Set(sectionIds.map(String))].filter((id) => siblings.includes(id));
    order.push(...siblings.filter((id) => !order.includes(id)));
    return { action: "order", summary: `Moved the "${section.title}" section`, edits: order.map((id, position) => ({ table: "goal_sections", key: { id }, set: { position } })) };
  });
}

export async function addSectionAction(view: string, parentId: string | null, title: string): Promise<GoalActionResult> {
  return change((plan, { organizationId }) => {
    if (!isGoalView(view)) throw new EditError("Pick one of the views.");
    const name = cleanText(title, 100);
    if (!name) throw new EditError("A section needs a name.");
    const parent = parentId ? sectionIn(plan, parentId) : null;
    if (parent && (parent.parentId || parent.view !== view)) throw new EditError("Sections nest one level only.");
    const siblings = plan.sections.filter((item) => item.view === view && item.parentId === (parent?.id ?? null));
    const id = randomUUID();
    return {
      id,
      action: "section",
      summary: parent ? `Added the "${name}" section under ${parent.title}` : `Added the "${name}" section`,
      edits: [{ table: "goal_sections", key: { id }, set: { organization_id: organizationId, view, parent_id: parent?.id ?? null, title: name, layout: "auto", position: nextPosition(siblings) } }],
    };
  });
}

export async function saveSectionAction(id: string, patch: { title?: string; note?: string | null }): Promise<GoalActionResult> {
  return change((plan) => {
    const section = sectionIn(plan, id);
    const set: Record<string, unknown> = {};
    if (patch?.title !== undefined) {
      const title = cleanText(patch.title, 100);
      if (!title) throw new EditError("A section needs a name.");
      set.title = title;
    }
    if (patch?.note !== undefined) set.note = cleanText(patch.note, 200);
    return {
      action: "section",
      summary: set.title && set.title !== section.title ? `Renamed the section "${section.title}" to "${set.title}"` : `Changed the note on ${section.title}`,
      edits: Object.keys(set).length ? [{ table: "goal_sections", key: { id: section.id }, set }] : [],
    };
  });
}

type Shelf = "active" | "archived" | "deleted";
const SHELF_WORDS: Record<Shelf, string> = { active: "Restored", archived: "Archived", deleted: "Deleted" };
const shelfColumns = (to: Shelf, now: string) => (to === "deleted" ? { deleted_at: now } : { archived_at: to === "archived" ? now : null });

export async function shelveGoalAction(id: string, to: Shelf): Promise<GoalActionResult> {
  return change((plan) => {
    if (!Object.hasOwn(SHELF_WORDS, to)) throw new EditError("That cannot be saved.");
    const goal = goalIn(plan, id);
    return { action: "goal", summary: `${SHELF_WORDS[to]} "${goal.name}"`, edits: [{ table: "goals", key: { id: goal.id }, set: shelfColumns(to, new Date().toISOString()) }] };
  });
}

/** A deleted section takes its subsections with it, and the goals that show nowhere else. */
export async function shelveSectionAction(id: string, to: Shelf): Promise<GoalActionResult> {
  return change((plan) => {
    if (!Object.hasOwn(SHELF_WORDS, to)) throw new EditError("That cannot be saved.");
    const section = sectionIn(plan, id);
    const set = shelfColumns(to, new Date().toISOString());
    if (to !== "deleted") return { action: "section", summary: `${SHELF_WORDS[to]} the "${section.title}" section`, edits: [{ table: "goal_sections", key: { id: section.id }, set }] };
    const gone = new Set([section.id, ...plan.sections.filter((item) => item.parentId === section.id).map((item) => item.id)]);
    const goals = plan.goals.filter((goal) => {
      const rows = plan.placements.filter((row) => row.goalId === goal.id);
      return rows.length > 0 && rows.every((row) => gone.has(row.sectionId));
    });
    return {
      action: "section",
      summary: `Deleted the "${section.title}" section${goals.length ? ` and ${goals.length} goal${goals.length === 1 ? "" : "s"} only in it` : ""}`,
      edits: [
        ...[...gone].map((sectionId): Edit => ({ table: "goal_sections", key: { id: sectionId }, set })),
        ...goals.map((goal): Edit => ({ table: "goals", key: { id: goal.id }, set })),
      ],
    };
  });
}

export async function addEntryAction(goalId: string, value: number, on: string, note: string): Promise<GoalActionResult> {
  return change((plan, { actor }) => {
    const goal = goalIn(plan, goalId);
    if (goal.type !== "manual") throw new EditError("Only manual goals take typed-in numbers.");
    const entry = entryInput(value, on, note, todayIso());
    return {
      action: "entry",
      summary: `${goal.name}: entered ${exactGoalNumber(entry.value, goal.unit)} for ${entry.on}`,
      edits: [{ table: "goal_entries", key: { id: randomUUID() }, set: { goal_id: goal.id, value: entry.value, entered_on: entry.on, note: entry.note, entered_by: actor, entered_at: new Date().toISOString() } }],
    };
  });
}

export async function removeEntryAction(id: string): Promise<GoalActionResult> {
  return change((plan) => {
    const entry = plan.entries.find((item) => item.id === id);
    if (!entry) throw new EditError("That entry was already removed.");
    const goal = goalIn(plan, entry.goalId);
    return {
      action: "entry",
      summary: `${goal.name}: removed the ${exactGoalNumber(entry.value, goal.unit)} entry for ${entry.on}`,
      edits: [{ table: "goal_entries", key: { id: entry.id }, set: { deleted_at: new Date().toISOString() } }],
    };
  });
}

/** The Undo on a message names its own change. Without one, the last change that can be undone. */
export async function undoGoalAction(logId?: string): Promise<GoalActionResult> {
  const only = typeof logId === "string" && /^\d{1,18}$/.test(logId) ? logId : undefined;
  if (logId !== undefined && !only) return { ok: false, message: "That change cannot be undone." };
  return asEditor(({ sql, organizationId, actor }) => undoChange(sql, organizationId, actor, only));
}

export async function goalLogAction(): Promise<{ ok: true; rows: GoalLogEntry[] } | { ok: false; message: string }> {
  const actor = await mayEditGoals();
  if ("error" in actor) return { ok: false, message: actor.error };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    return { ok: true, rows: await readGoalLog(sql, await leiloOrganizationId(sql)) };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}
