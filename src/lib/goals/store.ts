import type { Sql } from "@/lib/db";
import { EditError } from "@/lib/goals/edit";
import {
  isGoalView,
  type Goal,
  type GoalEntry,
  type GoalLogEntry,
  type GoalPlan,
  type GoalSection,
  type GoalType,
  type GoalUnit,
  type GoalView,
  type SectionLayout,
  type TerritoryTag,
} from "@/lib/goals/model";

/**
 * Reads and writes the goal tables. Goals are read live on every page load, so an edit shows at once; only ARK's
 * numbers are cached (facts.ts). Every write goes through `commit`, which saves the old and new values in `goal_log`
 * in the same transaction. Undo puts the old values back.
 */

type Row = Record<string, unknown>;

const TABLES = {
  goal_sections: { key: ["id"] },
  goals: { key: ["id"] },
  goal_placements: { key: ["goal_id", "section_id"] },
  goal_parents: { key: ["goal_id", "parent_id"] },
  goal_entries: { key: ["id"] },
} as const;
type Table = keyof typeof TABLES;

/** One row's change. A null `before` adds the row; a null `after` removes it. Otherwise only the columns that change. */
export type Change = { table: Table; key: Row; before: Row | null; after: Row | null };
/** What a caller asks for. `commit` reads the old values itself. */
export type Edit = { table: Table; key: Row; set: Row | null };

const text = (value: unknown) => (value == null || value === "" ? null : String(value));
const number = (value: unknown) => (value == null ? null : Number(value));
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value ?? ""));

export async function readGoalPlan(sql: Sql, organizationId: string): Promise<GoalPlan> {
  const [sections, goals, placements, parents, entries] = await Promise.all([
    sql`SELECT id, view, parent_id, title, note, layout, position, archived_at IS NOT NULL AS archived
        FROM goal_sections WHERE organization_id = ${organizationId} AND deleted_at IS NULL ORDER BY position, title`,
    sql`SELECT id, name, type, unit, metric, baseline, goal_value, goal_growth, quarter_targets, lower_is_better, territory, owner,
               notes, info, status_text, done, done_on::text AS done_on, archived_at IS NOT NULL AS archived
        FROM goals WHERE organization_id = ${organizationId} AND deleted_at IS NULL ORDER BY created_at, name`,
    sql`SELECT p.goal_id, p.section_id, p.position FROM goal_placements p
        JOIN goals g ON g.id = p.goal_id AND g.organization_id = ${organizationId} AND g.deleted_at IS NULL
        JOIN goal_sections s ON s.id = p.section_id AND s.deleted_at IS NULL
        ORDER BY p.position, g.created_at, g.name`,
    sql`SELECT p.goal_id, p.parent_id, p.grouping FROM goal_parents p
        JOIN goals g ON g.id = p.goal_id AND g.organization_id = ${organizationId} AND g.deleted_at IS NULL
        JOIN goals t ON t.id = p.parent_id AND t.deleted_at IS NULL`,
    sql`SELECT e.id, e.goal_id, e.value, e.entered_on::text AS entered_on, e.note, e.entered_by, e.entered_at FROM goal_entries e
        JOIN goals g ON g.id = e.goal_id AND g.organization_id = ${organizationId}
        WHERE e.deleted_at IS NULL ORDER BY e.entered_on DESC, e.entered_at DESC`,
  ]);
  return {
    sections: sections.map(
      (row): GoalSection => ({
        id: String(row.id),
        view: row.view as GoalView,
        parentId: text(row.parent_id),
        title: String(row.title),
        note: text(row.note),
        layout: row.layout as SectionLayout,
        position: Number(row.position),
        archived: row.archived === true,
      }),
    ),
    goals: goals.map(
      (row): Goal => ({
        id: String(row.id),
        name: String(row.name),
        type: row.type as GoalType,
        unit: row.unit as GoalUnit,
        metric: text(row.metric),
        baseline: number(row.baseline),
        goalValue: number(row.goal_value),
        goalGrowth: number(row.goal_growth),
        quarterTargets: Array.isArray(row.quarter_targets) && row.quarter_targets.length === 4 ? row.quarter_targets.map(Number) : null,
        lowerIsBetter: row.lower_is_better === true,
        territory: text(row.territory) as TerritoryTag | null,
        owner: text(row.owner),
        notes: text(row.notes),
        info: text(row.info),
        statusText: text(row.status_text),
        done: row.done === true,
        doneOn: text(row.done_on),
        archived: row.archived === true,
      }),
    ),
    placements: placements.map((row) => ({ goalId: String(row.goal_id), sectionId: String(row.section_id), position: Number(row.position) })),
    parents: parents.map((row) => ({ goalId: String(row.goal_id), parentId: String(row.parent_id), grouping: String(row.grouping) })),
    entries: entries.map(
      (row): GoalEntry => ({
        id: String(row.id),
        goalId: String(row.goal_id),
        value: Number(row.value),
        on: String(row.entered_on),
        note: text(row.note),
        by: String(row.entered_by),
        at: iso(row.entered_at),
      }),
    ),
  };
}

/** The statement that turns a row from `before` into `after`. Table and column names come from this file, never input. */
function changeQuery(sql: Sql, change: Pick<Change, "table" | "key" | "after"> & { adding: boolean }) {
  const { table, key, after, adding } = change;
  const keys = TABLES[table].key;
  const match = keys.map((column) => `t.${column} = r.${column}`).join(" AND ");
  if (!after) return sql.query(`DELETE FROM ${table} t USING jsonb_populate_record(NULL::${table}, $1::jsonb) r WHERE ${match}`, [JSON.stringify(key)]);
  const columns = Object.keys(after).filter((column) => /^[a-z_]+$/.test(column) && !(keys as readonly string[]).includes(column));
  const row = JSON.stringify({ ...after, ...key });
  if (adding) {
    const all = [...keys, ...columns].join(", ");
    return sql.query(`INSERT INTO ${table} (${all}) SELECT ${all} FROM jsonb_populate_record(NULL::${table}, $1::jsonb)`, [row]);
  }
  const set = columns.map((column) => `${column} = r.${column}`).join(", ");
  return sql.query(`UPDATE ${table} t SET ${set} FROM jsonb_populate_record(NULL::${table}, $1::jsonb) r WHERE ${match}`, [row]);
}

const OVERTAKEN = "22012";

/** The newest log entry. Every edit adds one, so an unchanged number means the goals are as they were read. */
async function readVersion(sql: Sql, organizationId: string): Promise<string> {
  const [row] = await sql`SELECT COALESCE(MAX(id), 0)::text AS version FROM goal_log WHERE organization_id = ${organizationId}`;
  return String(row.version);
}

/** Lets one edit through at a time, and fails it (division by zero) when another got in after `version` was read. */
function onlyIfUnchanged(sql: Sql, organizationId: string, version: string) {
  return [
    sql`SELECT pg_advisory_xact_lock(hashtext('goals'), hashtext(${organizationId}))`,
    sql`SELECT 1 / (CASE WHEN COALESCE(MAX(id), 0) = ${version}::bigint THEN 1 ELSE 0 END) FROM goal_log WHERE organization_id = ${organizationId}`,
  ];
}

/** Runs `work` again from the start, on freshly read goals, when someone else's edit got in first. */
async function retried<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== OVERTAKEN) throw error;
      if (attempt === 5) throw new EditError("Someone else is changing the goals right now. Try again.");
    }
  }
}

async function currentRow(sql: Sql, table: Table, key: Row): Promise<Row | null> {
  const match = TABLES[table].key.map((column) => `t.${column} = r.${column}`).join(" AND ");
  const rows = await sql.query(
    `SELECT to_jsonb(t) AS row FROM ${table} t JOIN jsonb_populate_record(NULL::${table}, $1::jsonb) r ON ${match}`,
    [JSON.stringify(key)],
  );
  return (rows[0]?.row as Row | undefined) ?? null;
}

/** Equal once saved: 5 and "5", and the same moment written two ways. */
export function sameValue(left: unknown, right: unknown): boolean {
  if (left == null || right == null) return left == null && right == null;
  if (typeof left === "object" || typeof right === "object") return JSON.stringify(left) === JSON.stringify(right);
  const [a, b] = [String(left), String(right)];
  if (a === b) return true;
  if (/^\d{4}-\d\d-\d\dT/.test(a) && /^\d{4}-\d\d-\d\dT/.test(b)) return Date.parse(a) === Date.parse(b);
  // Only when one side is a number: a goal renamed from "5" to "5.0" is a change.
  return (typeof left === "number" || typeof right === "number") && a.trim() !== "" && b.trim() !== "" && Number(a) === Number(b);
}

export type GoalChange = { action: string; summary: string; edits: Edit[] };

/**
 * Works a change out from the goals as they are now, then saves it with its log row. Returns the log entry's ID, or
 * null when nothing would change.
 */
export function editGoals<T extends GoalChange>(sql: Sql, organizationId: string, actor: string, build: (plan: GoalPlan) => T): Promise<{ change: T; logId: string | null }> {
  return retried(async () => {
    // Read before the goals, so an edit that lands in between is noticed.
    const version = await readVersion(sql, organizationId);
    const change = build(await readGoalPlan(sql, organizationId));
    return { change, logId: await commit(sql, organizationId, actor, version, change) };
  });
}

async function commit(sql: Sql, organizationId: string, actor: string, version: string, { action, summary, edits }: GoalChange): Promise<string | null> {
  const rows = await Promise.all(edits.map((edit) => currentRow(sql, edit.table, edit.key)));
  const changes: Change[] = [];
  edits.forEach((edit, index) => {
    const row = rows[index];
    if (!edit.set) {
      if (row) changes.push({ table: edit.table, key: edit.key, before: row, after: null });
      return;
    }
    if (!row) {
      changes.push({ table: edit.table, key: edit.key, before: null, after: edit.set });
      return;
    }
    const columns = Object.keys(edit.set).filter((column) => !sameValue(row[column], edit.set![column]));
    if (!columns.length) return;
    const pick = (from: Row) => Object.fromEntries(columns.map((column) => [column, from[column] ?? null]));
    changes.push({ table: edit.table, key: edit.key, before: pick(row), after: pick(edit.set) });
  });
  if (!changes.length) return null;
  const results = await sql.transaction([
    ...onlyIfUnchanged(sql, organizationId, version),
    ...changes.map((change) => changeQuery(sql, { ...change, adding: change.before == null })),
    sql`INSERT INTO goal_log (organization_id, actor, action, summary, changes)
        VALUES (${organizationId}, ${actor}, ${action}, ${summary.slice(0, 500)}, ${JSON.stringify(changes)}::jsonb)
        RETURNING id::text AS log_id`,
  ]);
  return String(results.at(-1)![0].log_id);
}

/** What puts a change back. Goals, sections and entries that were added are marked deleted, so nothing is lost. */
export function reverseChange(change: Change, now: string): { after: Row | null; adding: boolean } {
  if (change.after == null) return { after: change.before, adding: true };
  if (change.before != null) return { after: change.before, adding: false };
  const keepsRow = TABLES[change.table].key.length === 1;
  return keepsRow ? { after: { deleted_at: now }, adding: false } : { after: null, adding: false };
}

/** Whether the row no longer holds what the change wrote. */
export function changedSince(change: Change, row: Row | null): boolean {
  if (!change.after) return row != null;
  return !row || Object.keys(change.after).some((column) => !sameValue(row[column], change.after![column]));
}

/**
 * Puts back one of this person's changes: the one named, or the last that can be. A change someone has edited over
 * since is passed by and named in the message, so it does not block the older ones.
 */
export function undoChange(sql: Sql, organizationId: string, actor: string, logId?: string): Promise<{ ok: boolean; message: string }> {
  return retried(async () => {
    const version = await readVersion(sql, organizationId);
    // `log_id`, because sorting a text column called id would put 9 after 10.
    const log = await sql`
      SELECT id::text AS log_id, summary, changes FROM goal_log
      WHERE organization_id = ${organizationId} AND actor = ${actor} AND undone_at IS NULL AND action <> 'undo'
        AND (${logId ?? null}::bigint IS NULL OR id = ${logId ?? null}::bigint)
      ORDER BY goal_log.id DESC LIMIT 30
    `;
    if (!log.length) return { ok: false, message: logId ? "That change was already undone." : "There is nothing of yours to undo." };
    for (const [index, entry] of log.entries()) {
      const changes = entry.changes as Change[];
      const rows = await Promise.all(changes.map((change) => currentRow(sql, change.table, change.key)));
      if (changes.some((change, at) => changedSince(change, rows[at]))) continue;
      if (await usedSince(sql, organizationId, String(entry.log_id), changes)) continue;
      const now = new Date().toISOString();
      // Rows go back in reverse order, so a goal exists again before its links do.
      const back = [...changes].reverse().map((change) => ({ change, ...reverseChange(change, now) }));
      await sql.transaction([
        ...onlyIfUnchanged(sql, organizationId, version),
        ...back.map(({ change, after, adding }) => changeQuery(sql, { table: change.table, key: change.key, after, adding })),
        sql`UPDATE goal_log SET undone_at = now() WHERE id = ${String(entry.log_id)}`,
        sql`INSERT INTO goal_log (organization_id, actor, action, summary) VALUES (${organizationId}, ${actor}, 'undo', ${`Undid: ${entry.summary}`})`,
      ]);
      const skipped = index ? `. Left "${log[0].summary}", which was changed again since` : "";
      return { ok: true, message: `Undid: ${entry.summary}${skipped}` };
    }
    return { ok: false, message: `"${log[0].summary}" was changed again since, so it was not undone.` };
  });
}

/** Undoing an added goal, section or entry deletes it, so not when a later edit that still stands touches it. */
async function usedSince(sql: Sql, organizationId: string, logId: string, changes: Change[]) {
  const added = changes.filter((change) => change.before == null && TABLES[change.table].key.length === 1).map((change) => `%${String(change.key.id)}%`);
  if (!added.length) return false;
  const [row] = await sql`
    SELECT EXISTS (
      SELECT 1 FROM goal_log WHERE organization_id = ${organizationId} AND id > ${logId}::bigint AND undone_at IS NULL
        AND action <> 'undo' AND changes::text LIKE ANY (${added}::text[])
    ) AS used
  `;
  return row.used === true;
}

export async function readGoalLog(sql: Sql, organizationId: string, limit = 100): Promise<GoalLogEntry[]> {
  const rows = await sql`
    SELECT id::text AS log_id, at, actor, action, summary, undone_at IS NOT NULL AS undone
    FROM goal_log WHERE organization_id = ${organizationId} ORDER BY goal_log.id DESC LIMIT ${limit}
  `;
  return rows.map((row) => ({
    id: String(row.log_id),
    at: iso(row.at),
    actor: String(row.actor),
    action: String(row.action),
    summary: String(row.summary),
    undone: row.undone === true,
  }));
}

export type GoalPrefs = { view: GoalView; closed: string[] };

export async function readGoalPrefs(sql: Sql, email: string): Promise<GoalPrefs> {
  const [row] = await sql`SELECT view, closed FROM goal_prefs WHERE email = ${email}`;
  return {
    view: isGoalView(row?.view) ? row.view : "overall",
    closed: Array.isArray(row?.closed) ? row.closed.filter((id: unknown): id is string => typeof id === "string") : [],
  };
}

export async function saveGoalPrefs(sql: Sql, email: string, prefs: GoalPrefs) {
  await sql`
    INSERT INTO goal_prefs (email, view, closed) VALUES (${email}, ${prefs.view}, ${JSON.stringify(prefs.closed)}::jsonb)
    ON CONFLICT (email) DO UPDATE SET view = EXCLUDED.view, closed = EXCLUDED.closed, updated_at = now()
  `;
}
