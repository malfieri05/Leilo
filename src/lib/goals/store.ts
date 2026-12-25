import type { Sql } from "@/lib/db";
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

/** Fails the transaction when the row is no longer as it was read, and holds it until the transaction ends. */
function unchangedQuery(sql: Sql, table: Table, key: Row, row: Row) {
  const match = TABLES[table].key.map((column) => `t.${column} = r.${column}`).join(" AND ");
  return sql.query(
    `SELECT 1 / (SELECT COUNT(*) FROM (
       SELECT 1 FROM ${table} t JOIN jsonb_populate_record(NULL::${table}, $1::jsonb) r ON ${match}
       WHERE to_jsonb(t) = $2::jsonb FOR UPDATE OF t
     ) same)`,
    [JSON.stringify(key), JSON.stringify(row)],
  );
}

/** Division by zero from unchangedQuery, or a row someone else just added: read again and retry. */
const wasOvertaken = (error: unknown) => ["22012", "23505"].includes(String((error as { code?: unknown } | null)?.code));

async function retried<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt === 3 || !wasOvertaken(error)) throw error;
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

/** Saves the edits and one log row together. Returns false when nothing would change. */
export function commit(sql: Sql, organizationId: string, actor: string, action: string, summary: string, edits: Edit[]) {
  return retried(() => commitOnce(sql, organizationId, actor, action, summary, edits));
}

async function commitOnce(sql: Sql, organizationId: string, actor: string, action: string, summary: string, edits: Edit[]) {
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
  if (!changes.length) return false;
  await sql.transaction([
    ...edits.flatMap((edit, index) => (rows[index] ? [unchangedQuery(sql, edit.table, edit.key, rows[index]!)] : [])),
    ...changes.map((change) => changeQuery(sql, { ...change, adding: change.before == null })),
    sql`INSERT INTO goal_log (organization_id, actor, action, summary, changes)
        VALUES (${organizationId}, ${actor}, ${action}, ${summary.slice(0, 500)}, ${JSON.stringify(changes)}::jsonb)`,
  ]);
  return true;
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
 * Puts back this person's last change. Pressing it again goes one further back. With `skipChanged`, a change someone
 * has edited over since is passed by, so it does not block the older ones.
 */
export function undoLast(sql: Sql, organizationId: string, actor: string, skipChanged = false): Promise<{ ok: boolean; message: string }> {
  return retried(() => undoOnce(sql, organizationId, actor, skipChanged));
}

async function undoOnce(sql: Sql, organizationId: string, actor: string, skipChanged: boolean) {
  // `log_id`, because sorting a text column called id would put 9 after 10.
  const log = await sql`
    SELECT id::text AS log_id, summary, changes FROM goal_log
    WHERE organization_id = ${organizationId} AND actor = ${actor} AND undone_at IS NULL AND action <> 'undo'
    ORDER BY goal_log.id DESC LIMIT ${skipChanged ? 30 : 1}
  `;
  if (!log.length) return { ok: false, message: "There is nothing of yours to undo." };
  for (const entry of log) {
    const changes = entry.changes as Change[];
    const rows = await Promise.all(changes.map((change) => currentRow(sql, change.table, change.key)));
    if (changes.some((change, index) => changedSince(change, rows[index]))) continue;
    const now = new Date().toISOString();
    // Rows go back in reverse order, so a goal exists again before its links do.
    const back = [...changes].reverse().map((change) => ({ change, ...reverseChange(change, now) }));
    await sql.transaction([
      sql`SELECT 1 / (SELECT COUNT(*) FROM (SELECT 1 FROM goal_log WHERE id = ${String(entry.log_id)} AND undone_at IS NULL FOR UPDATE) open)`,
      ...changes.flatMap((change, index) => (rows[index] ? [unchangedQuery(sql, change.table, change.key, rows[index]!)] : [])),
      ...back.map(({ change, after, adding }) => changeQuery(sql, { table: change.table, key: change.key, after, adding })),
      sql`UPDATE goal_log SET undone_at = now() WHERE id = ${String(entry.log_id)}`,
      sql`INSERT INTO goal_log (organization_id, actor, action, summary) VALUES (${organizationId}, ${actor}, 'undo', ${`Undid: ${entry.summary}`})`,
    ]);
    return { ok: true, message: `Undid: ${entry.summary}` };
  }
  return { ok: false, message: `"${log[0].summary}" was changed again since, so it was not undone.` };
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
