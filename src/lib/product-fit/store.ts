import { FIT_RULES, startingFitRule, type FitRule } from "@/config/product-fit";
import type { Sql } from "@/lib/db";
import { POD_KINDS, type PodKind } from "@/lib/pods/events";
import { cleanFitConfig, cleanSettings, ruleFor, STARTING_FIT_CONFIG, type FitConfig, type FitSettings } from "@/lib/product-fit/model";

/** The rules as edited now, and the ones POD Gaps uses (applied by "Recalculate now" or the sync after a change). */
export type FitState = {
  config: FitConfig;
  version: number;
  applied: FitConfig;
  appliedVersion: number;
  appliedAt: string | null;
  appliedBy: string | null;
};

export type FitSettingKey = keyof FitSettings;

export type FitLogEntry = {
  id: string;
  at: string;
  actor: string;
  action: "rule" | "setting" | "reset" | "apply";
  industry: string | null;
  kind: PodKind | null;
  setting: string | null;
  from: string | null;
  to: string | null;
};

const iso = (value: unknown) => (value == null ? null : value instanceof Date ? value.toISOString() : String(value));

export async function readFitState(sql: Sql, organizationId: string): Promise<FitState> {
  const [rules, settings] = await Promise.all([
    sql`SELECT industry, product_type, rule FROM product_fit_rules WHERE organization_id = ${organizationId} ORDER BY industry, product_type`,
    sql`
      SELECT min_adoption, min_active, version, applied, applied_version, applied_at, applied_by
      FROM product_fit_settings WHERE organization_id = ${organizationId}
    `,
  ]);
  const overrides: FitConfig["rules"] = {};
  for (const row of rules) {
    const kind = String(row.product_type) as PodKind;
    const rule = String(row.rule) as FitRule;
    if (POD_KINDS.includes(kind) && FIT_RULES.includes(rule)) (overrides[String(row.industry)] ??= {})[kind] = rule;
  }
  const saved = settings[0];
  return {
    config: { rules: overrides, settings: saved ? cleanSettings(Number(saved.min_adoption), Number(saved.min_active)) : { ...STARTING_FIT_CONFIG.settings } },
    version: Number(saved?.version ?? 0),
    applied: saved?.applied ? cleanFitConfig(saved.applied) : STARTING_FIT_CONFIG,
    appliedVersion: Number(saved?.applied_version ?? 0),
    appliedAt: iso(saved?.applied_at),
    appliedBy: saved?.applied_by == null ? null : String(saved.applied_by),
  };
}

const bumpVersion = (sql: Sql, organizationId: string, actor: string) => sql`
  INSERT INTO product_fit_settings (organization_id, version, updated_by, updated_at)
  VALUES (${organizationId}, 1, ${actor}, now())
  ON CONFLICT (organization_id) DO UPDATE
  SET version = product_fit_settings.version + 1, updated_by = ${actor}, updated_at = now()
`;

/** Sets one cell. Returns the rule it had, or null when nothing changed. */
export async function setFitRule(sql: Sql, organizationId: string, actor: string, industry: string, kind: PodKind, rule: FitRule) {
  const state = await readFitState(sql, organizationId);
  const from = ruleFor(state.config, industry, kind);
  if (from === rule) return null;
  await sql.transaction([
    sql`
      INSERT INTO product_fit_rules (organization_id, industry, product_type, rule, updated_by)
      VALUES (${organizationId}, ${industry}, ${kind}, ${rule}, ${actor})
      ON CONFLICT (organization_id, industry, product_type) DO UPDATE
      SET rule = EXCLUDED.rule, updated_by = EXCLUDED.updated_by, updated_at = now()
    `,
    bumpVersion(sql, organizationId, actor),
    sql`
      INSERT INTO product_fit_log (organization_id, actor, action, industry, product_type, from_value, to_value)
      VALUES (${organizationId}, ${actor}, 'rule', ${industry}, ${kind}, ${from}, ${rule})
    `,
  ]);
  return from;
}

/**
 * Sets the adoption threshold (a share, 0 to 1) or the minimum active locations. Returns the old value, or null when
 * nothing changed. Throws on a value out of range.
 */
export async function setFitSetting(sql: Sql, organizationId: string, actor: string, key: FitSettingKey, value: number) {
  if (!validFitSetting(key, value)) throw new Error("That value is out of range.");
  const state = await readFitState(sql, organizationId);
  const from = state.config.settings[key];
  if (from === value) return null;
  await sql.transaction([
    key === "minAdoption"
      ? sql`
          INSERT INTO product_fit_settings (organization_id, min_adoption, updated_by)
          VALUES (${organizationId}, ${value}, ${actor})
          ON CONFLICT (organization_id) DO UPDATE SET min_adoption = EXCLUDED.min_adoption
        `
      : sql`
          INSERT INTO product_fit_settings (organization_id, min_active, updated_by)
          VALUES (${organizationId}, ${value}, ${actor})
          ON CONFLICT (organization_id) DO UPDATE SET min_active = EXCLUDED.min_active
        `,
    bumpVersion(sql, organizationId, actor),
    sql`
      INSERT INTO product_fit_log (organization_id, actor, action, setting, from_value, to_value)
      VALUES (${organizationId}, ${actor}, 'setting', ${key}, ${String(from)}, ${String(value)})
    `,
  ]);
  return from;
}

/** Back to the starting rules and settings. The applied rules stay until the next "Recalculate now" or sync. */
export async function resetFitRules(sql: Sql, organizationId: string, actor: string) {
  const { minAdoption, minActive } = STARTING_FIT_CONFIG.settings;
  await sql.transaction([
    sql`DELETE FROM product_fit_rules WHERE organization_id = ${organizationId}`,
    sql`
      INSERT INTO product_fit_settings (organization_id, min_adoption, min_active, updated_by)
      VALUES (${organizationId}, ${minAdoption}, ${minActive}, ${actor})
      ON CONFLICT (organization_id) DO UPDATE SET min_adoption = EXCLUDED.min_adoption, min_active = EXCLUDED.min_active
    `,
    bumpVersion(sql, organizationId, actor),
    sql`
      INSERT INTO product_fit_log (organization_id, actor, action, to_value)
      VALUES (${organizationId}, ${actor}, 'reset', 'starting rules')
    `,
  ]);
}

/**
 * POD Gaps starts using the rules as they are now. `actor` is the admin, or "sync" after a sync. Returns the config
 * applied, or null when it was already applied.
 */
export async function applyFitRules(sql: Sql, organizationId: string, actor: string, force = false) {
  const state = await readFitState(sql, organizationId);
  if (!force && state.version === state.appliedVersion) return null;
  const applied = JSON.stringify(state.config);
  await sql.transaction([
    sql`
      INSERT INTO product_fit_settings (organization_id, applied, applied_version, applied_at, applied_by)
      VALUES (${organizationId}, ${applied}::jsonb, ${state.version}, now(), ${actor})
      ON CONFLICT (organization_id) DO UPDATE
      SET applied = EXCLUDED.applied, applied_version = ${state.version}, applied_at = now(), applied_by = ${actor}
    `,
    sql`
      INSERT INTO product_fit_log (organization_id, actor, action, to_value)
      VALUES (${organizationId}, ${actor}, 'apply', ${`version ${state.version}`})
    `,
  ]);
  return state.config;
}

export async function readFitLog(sql: Sql, organizationId: string, limit = 200): Promise<FitLogEntry[]> {
  const rows = await sql`
    SELECT id::text, at, actor, action, industry, product_type, setting, from_value, to_value
    FROM product_fit_log WHERE organization_id = ${organizationId}
    ORDER BY at DESC, id DESC LIMIT ${limit}
  `;
  return rows.map((row) => ({
    id: String(row.id),
    at: iso(row.at) ?? "",
    actor: String(row.actor),
    action: String(row.action) as FitLogEntry["action"],
    industry: row.industry == null ? null : String(row.industry),
    kind: row.product_type == null ? null : (String(row.product_type) as PodKind),
    setting: row.setting == null ? null : String(row.setting),
    from: row.from_value == null ? null : String(row.from_value),
    to: row.to_value == null ? null : String(row.to_value),
  }));
}

export function validFitSetting(key: FitSettingKey, value: number) {
  if (!Number.isFinite(value)) return false;
  const kept = key === "minAdoption" ? cleanSettings(value, 1).minAdoption : cleanSettings(0, value).minActive;
  return kept === value;
}

/** The starting rule, for the grid's "changed from the starting rule" marks. */
export function isStartingRule(industry: string, kind: PodKind, rule: FitRule) {
  return startingFitRule(industry, kind) === rule;
}

