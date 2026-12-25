import { seedRows } from "@/lib/goals/seed";

/**
 * Tables for the Goals page (`/goals`), added to `schemaStatements`. Deleting on the page only sets `deleted_at`, so
 * undo works and a seeded row is not added back by a later deploy.
 */
export const goalSchemaStatements = [
  `CREATE TABLE IF NOT EXISTS goal_sections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    view text NOT NULL CHECK (view IN ('overall', 'nationwide', 'southeast', 'california')),
    parent_id uuid REFERENCES goal_sections(id),
    title text NOT NULL,
    note text,
    layout text NOT NULL DEFAULT 'auto',
    position int NOT NULL DEFAULT 0,
    archived_at timestamptz,
    deleted_at timestamptz
  )`,
  // baseline, goal_value and quarter_targets are in the goal's unit; percents are shares (0.15). A null baseline on an
  // auto goal means ARK's own 2026 number. goal_growth (0.2 is +20% on the baseline) is used when goal_value is null.
  `CREATE TABLE IF NOT EXISTS goals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name text NOT NULL,
    type text NOT NULL CHECK (type IN ('auto', 'manual', 'checkbox', 'status')),
    unit text NOT NULL DEFAULT 'usd' CHECK (unit IN ('usd', 'count', 'pct')),
    metric text,
    baseline numeric,
    goal_value numeric,
    goal_growth numeric,
    quarter_targets jsonb,
    lower_is_better boolean NOT NULL DEFAULT false,
    territory text CHECK (territory IN ('national', 'nationwide', 'southeast', 'california')),
    owner text,
    notes text,
    info text,
    status_text text,
    done boolean NOT NULL DEFAULT false,
    done_on date,
    archived_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Where a goal shows. One goal can be in several sections and views; it is the same goal in each.
  `CREATE TABLE IF NOT EXISTS goal_placements (
    goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    section_id uuid NOT NULL REFERENCES goal_sections(id) ON DELETE CASCADE,
    position int NOT NULL DEFAULT 0,
    PRIMARY KEY (goal_id, section_id)
  )`,
  // Sum checks: goal_id adds up into parent_id with the other goals of the same grouping (Channels, Territories).
  `CREATE TABLE IF NOT EXISTS goal_parents (
    goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    parent_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    grouping text NOT NULL,
    PRIMARY KEY (goal_id, parent_id),
    CHECK (goal_id <> parent_id)
  )`,
  // Every value typed in for a manual goal, such as EBITDA. The newest entered_on is the goal's current number.
  `CREATE TABLE IF NOT EXISTS goal_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    value numeric NOT NULL,
    entered_on date NOT NULL,
    note text,
    entered_by text NOT NULL,
    entered_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS goal_entries_goal_idx ON goal_entries (goal_id, entered_on DESC)`,
  // Who changed what. changes holds each row's old and new values, which is also what undo puts back.
  `CREATE TABLE IF NOT EXISTS goal_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    actor text NOT NULL,
    action text NOT NULL,
    summary text NOT NULL,
    changes jsonb NOT NULL DEFAULT '[]'::jsonb,
    undone_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS goal_log_at_idx ON goal_log (organization_id, id DESC)`,
  // Each person's last view and closed sections.
  `CREATE TABLE IF NOT EXISTS goal_prefs (
    email text PRIMARY KEY,
    view text NOT NULL DEFAULT 'overall',
    closed jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  // The customer count on a day. HubSpot Type has no history, so Dec 31 cannot be read back later.
  `CREATE TABLE IF NOT EXISTS goal_snapshots (
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    metric text NOT NULL,
    day date NOT NULL,
    value numeric NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, metric, day)
  )`,
];

/** Fills the tables from docs/goals-2027.md the first time. Runs after the organization row exists. */
export function goalSeedStatements() {
  const rows = seedRows();
  const json = (value: unknown) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  const org = `(SELECT id FROM organizations WHERE name = 'Leilo' LIMIT 1)`;
  // Parent sections come before their subsections in one INSERT; the foreign key is checked at the end of the statement.
  return [
    `INSERT INTO goal_sections (id, organization_id, view, parent_id, title, note, layout, position)
     SELECT r.id, ${org}, r.view, r.parent_id, r.title, r.note, r.layout, r.position
     FROM jsonb_to_recordset(${json(rows.sections)}) AS r(id uuid, view text, parent_id uuid, title text, note text, layout text, position int)
     ON CONFLICT (id) DO NOTHING`,
    // Placements and parents are added only with a new goal, so one removed on the page stays removed.
    `WITH added AS (
       INSERT INTO goals (id, organization_id, name, type, unit, metric, baseline, goal_value, goal_growth, quarter_targets,
                          lower_is_better, territory, notes, info, status_text)
       SELECT r.id, ${org}, r.name, r.type, r.unit, r.metric, r.baseline, r.goal_value, r.goal_growth,
              NULLIF(r.quarter_targets, 'null'::jsonb), r.lower_is_better, r.territory, r.notes, r.info, r.status_text
       FROM jsonb_to_recordset(${json(rows.goals)}) AS r(id uuid, name text, type text, unit text, metric text, baseline numeric,
            goal_value numeric, goal_growth numeric, quarter_targets jsonb, lower_is_better boolean, territory text, notes text, info text,
            status_text text)
       ON CONFLICT (id) DO NOTHING
       RETURNING id
     ), placed AS (
       INSERT INTO goal_placements (goal_id, section_id, position)
       SELECT r.goal_id, r.section_id, r.position
       FROM jsonb_to_recordset(${json(rows.placements)}) AS r(goal_id uuid, section_id uuid, position int)
       JOIN added ON added.id = r.goal_id
       ON CONFLICT DO NOTHING
     )
     INSERT INTO goal_parents (goal_id, parent_id, grouping)
     SELECT r.goal_id, r.parent_id, r.grouping
     FROM jsonb_to_recordset(${json(rows.parents)}) AS r(goal_id uuid, parent_id uuid, grouping text)
     JOIN added ON added.id = r.goal_id
     ON CONFLICT DO NOTHING`,
  ];
}
