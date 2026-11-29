import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  isLeiloBrand,
  matchesCompetitorSet,
  normalizeBrandName,
  parseSpinsMeasure,
  resolveSpinsDumpId,
  weightedSpinsMeasure,
  SPINS_COMPETITOR_BRANDS,
  SPINS_PERIOD_WEEKS,
  SPINS_REPORT_KINDS,
  spinsDumpLabel,
  spinsPartnerSlug,
  type SpinsDumpOption,
  type SpinsPeriodWeeks,
  type SpinsQuery,
  type SpinsReportKind,
  type SpinsScope,
} from "@/lib/sources/spins-model";

export type SpinsTableRow = {
  brand: string | null;
  itemLabel: string | null;
  upc: string | null;
  retailer: string | null;
  geography: string | null;
  dollars: number;
  units: number;
  rank: number | null;
  dollarsPct: number | null;
  unitsPct: number | null;
};

export type SpinsComparisonRow = {
  brand: string;
  dollars: number;
  dollarsPerTdp: number | null;
  dollarsPerStoreWeekItem: number | null;
  unitsPerStoreWeekItem: number | null;
  leilo: boolean;
};

export type SpinsOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      release: { syncedAt: string | null; rowCount: number; label: string } | null;
      coverage: Record<string, boolean>;
      summary: {
        inViewDollars: number;
        inViewUnits: number;
        leiloDollars: number;
        competitorDollars: number;
        heldOut: number;
      };
      rows: SpinsTableRow[];
      comparison: SpinsComparisonRow[];
    };

export function coverageKey(report: SpinsReportKind, weeks: SpinsPeriodWeeks) {
  return `${report}:${weeks}`;
}

export async function loadSpinsDumps(query: SpinsQuery): Promise<SpinsDumpOption[]> {
  if (!hasDatabase()) return [];
  const sql = getSql();
  if (!sql) return [];
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    return listDumps(sql, organizationId, spinsPartnerSlug(query.report, query.weeks));
  } catch {
    return [];
  }
}

export async function loadSpins(query: SpinsQuery): Promise<SpinsOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const partner = spinsPartnerSlug(query.report, query.weeks);
    const [coverage, dumps] = await Promise.all([
      loadCoverage(sql, organizationId),
      listDumps(sql, organizationId, partner),
    ]);
    const dumpId = resolveSpinsDumpId(query.dump, dumps);
    const release = dumpId ? await loadReleaseById(sql, organizationId, partner, dumpId) : null;
    if (!release) {
      return {
        state: "ready",
        release: null,
        coverage,
        summary: emptySummary(),
        rows: [],
        comparison: [],
      };
    }
    const [summaryBits, grouped, rows] = await Promise.all([
      loadSummary(sql, organizationId, release.id),
      loadGrouped(sql, organizationId, release.id),
      loadRows(sql, organizationId, release.id, query.scope),
    ]);
    let leiloDollars = 0;
    let competitorDollars = 0;
    for (const row of grouped.values()) {
      if (isLeiloBrand(row.brand)) leiloDollars += row.dollars;
      if (matchesCompetitorSet(row.brand)) competitorDollars += row.dollars;
    }
    return {
      state: "ready",
      release: { syncedAt: release.syncedAt, rowCount: release.rowCount, label: release.label },
      coverage,
      summary: {
        inViewDollars: summaryBits.inViewDollars,
        inViewUnits: summaryBits.inViewUnits,
        leiloDollars,
        competitorDollars,
        heldOut: summaryBits.heldOut,
      },
      rows,
      comparison: comparisonFrom(grouped),
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function loadCoverage(sql: Sql, organizationId: string) {
  const coverage: Record<string, boolean> = {};
  for (const report of SPINS_REPORT_KINDS) {
    for (const weeks of SPINS_PERIOD_WEEKS) coverage[coverageKey(report, weeks)] = false;
  }
  const rows = asRows(
    await sql.query(
      `SELECT report_kind, period_weeks, COUNT(*) FILTER (WHERE included)::int AS visible
       FROM spins_rows
       WHERE organization_id = $1
       GROUP BY report_kind, period_weeks`,
      [organizationId],
    ),
  );
  for (const row of rows) {
    const report = text(row.report_kind);
    const weeks = num(row.period_weeks);
    if (!isReport(report) || !isWeeks(weeks)) continue;
    coverage[coverageKey(report, weeks)] = num(row.visible) > 0;
  }
  return coverage;
}

async function listDumps(sql: Sql, organizationId: string, partner: string): Promise<SpinsDumpOption[]> {
  const rows = asRows(
    await sql.query(
      `SELECT s.id, s.finished_at, s.started_at,
              (
                SELECT r.payload->>'driveFile'
                FROM raw_payloads r
                WHERE r.sync_run_id = s.id
                  AND r.kind = 'category'
                ORDER BY r.received_at DESC
                LIMIT 1
              ) AS drive_file
       FROM sync_runs s
       JOIN source_connections c ON c.id = s.connection_id
       WHERE c.organization_id = $1
         AND c.source = 'spins'
         AND c.partner = $2
         AND s.status = 'ok'
       ORDER BY COALESCE(s.finished_at, s.started_at) DESC`,
      [organizationId, partner],
    ),
  );
  return rows.map((row) => ({
    id: text(row.id),
    label: spinsDumpLabel(row.finished_at ? text(row.finished_at) : null, row.drive_file ? text(row.drive_file) : null),
  }));
}

async function loadReleaseById(sql: Sql, organizationId: string, partner: string, syncRunId: string) {
  const row = first(
    await sql.query(
      `SELECT s.id, s.finished_at, s.row_count,
              (
                SELECT r.payload->>'driveFile'
                FROM raw_payloads r
                WHERE r.sync_run_id = s.id
                  AND r.kind = 'category'
                ORDER BY r.received_at DESC
                LIMIT 1
              ) AS drive_file
       FROM sync_runs s
       JOIN source_connections c ON c.id = s.connection_id
       WHERE c.organization_id = $1
         AND c.source = 'spins'
         AND c.partner = $2
         AND s.id = $3
         AND s.status = 'ok'
       LIMIT 1`,
      [organizationId, partner, syncRunId],
    ),
  );
  if (!row.id) return null;
  const syncedAt = row.finished_at ? text(row.finished_at) : null;
  const driveFile = row.drive_file ? text(row.drive_file) : null;
  return {
    id: text(row.id),
    syncedAt,
    rowCount: num(row.row_count),
    label: spinsDumpLabel(syncedAt, driveFile),
  };
}

async function loadSummary(sql: Sql, organizationId: string, syncRunId: string) {
  const row = first(
    await sql.query(
      `SELECT
         COALESCE(SUM(dollars) FILTER (WHERE included), 0) AS in_view_dollars,
         COALESCE(SUM(units) FILTER (WHERE included), 0) AS in_view_units,
         COUNT(*) FILTER (WHERE NOT included)::int AS held_out
       FROM spins_rows
       WHERE organization_id = $1
         AND sync_run_id = $2`,
      [organizationId, syncRunId],
    ),
  );
  return {
    inViewDollars: num(row.in_view_dollars),
    inViewUnits: num(row.in_view_units),
    heldOut: num(row.held_out),
  };
}

async function loadGrouped(sql: Sql, organizationId: string, syncRunId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT COALESCE(brand, '') AS brand,
              COALESCE(dollars, 0) AS dollars,
              COALESCE(
                payload->>'Dollars/TDP',
                payload->>'Dollars / TDP',
                payload->>'Dollar Sales/TDP'
              ) AS dollars_per_tdp,
              COALESCE(
                payload->>'$/S/W/Item',
                payload->>'$ / S / W / Item',
                payload->>'Dollars/S/W/Item'
              ) AS dollars_per_sw_item,
              COALESCE(
                payload->>'U/S/W/Item',
                payload->>'Units/S/W/Item'
              ) AS units_per_sw_item
       FROM spins_rows
       WHERE organization_id = $1
         AND sync_run_id = $2
         AND included = true`,
      [organizationId, syncRunId],
    ),
  );
  const grouped = new Map<string, BrandMeasures>();
  for (const row of rows) {
    const brand = text(row.brand);
    const current = grouped.get(brand) ?? emptyMeasures(brand);
    const dollars = num(row.dollars);
    current.dollars += dollars;
    current.tdp.push({ weight: dollars, value: parseSpinsMeasure(text(row.dollars_per_tdp)) });
    current.dollarsPerStoreWeek.push({ weight: dollars, value: parseSpinsMeasure(text(row.dollars_per_sw_item)) });
    current.unitsPerStoreWeek.push({ weight: dollars, value: parseSpinsMeasure(text(row.units_per_sw_item)) });
    grouped.set(brand, current);
  }
  return grouped;
}

async function loadRows(sql: Sql, organizationId: string, syncRunId: string, scope: SpinsScope) {
  const params: unknown[] = [organizationId, syncRunId];
  const scopeSqlText = scopeSql(scope, params);
  const rows = asRows(
    await sql.query(
      `SELECT brand, item_label, upc, retailer, geography, dollars, units, rank, dollars_pct_chg, units_pct_chg
       FROM spins_rows
       WHERE organization_id = $1
         AND sync_run_id = $2
         AND included = true
         ${scopeSqlText}
       ORDER BY dollars DESC NULLS LAST, brand
       LIMIT 50`,
      params,
    ),
  );
  return rows.map((row) => ({
    brand: text(row.brand) || null,
    itemLabel: text(row.item_label) || null,
    upc: text(row.upc) || null,
    retailer: text(row.retailer) || null,
    geography: text(row.geography) || null,
    dollars: num(row.dollars),
    units: num(row.units),
    rank: row.rank == null ? null : num(row.rank),
    dollarsPct: row.dollars_pct_chg == null ? null : num(row.dollars_pct_chg),
    unitsPct: row.units_pct_chg == null ? null : num(row.units_pct_chg),
  }));
}

function comparisonFrom(grouped: Map<string, BrandMeasures>) {
  const rows: SpinsComparisonRow[] = [];
  const leilo = [...grouped.values()].filter((row) => isLeiloBrand(row.brand));
  if (leilo.length > 0) rows.push(comparisonRow("Leilo", leilo, true));
  for (const brand of SPINS_COMPETITOR_BRANDS) {
    const match = [...grouped.values()].filter((row) => normalizeBrandName(row.brand) === normalizeBrandName(brand));
    rows.push(comparisonRow(brand, match, false));
  }
  return rows;
}

function comparisonRow(brand: string, matches: BrandMeasures[], leilo: boolean): SpinsComparisonRow {
  const points = matches.flatMap((row) => [
    { tdp: row.tdp, dollarsPerStoreWeek: row.dollarsPerStoreWeek, unitsPerStoreWeek: row.unitsPerStoreWeek },
  ]);
  return {
    brand,
    dollars: matches.reduce((sum, row) => sum + row.dollars, 0),
    dollarsPerTdp: weightedSpinsMeasure(points.flatMap((row) => row.tdp)),
    dollarsPerStoreWeekItem: weightedSpinsMeasure(points.flatMap((row) => row.dollarsPerStoreWeek)),
    unitsPerStoreWeekItem: weightedSpinsMeasure(points.flatMap((row) => row.unitsPerStoreWeek)),
    leilo,
  };
}

function scopeSql(scope: SpinsScope, params: unknown[]) {
  if (scope === "all") return "";
  const slots = SPINS_COMPETITOR_BRANDS.map((brand) => bind(params, normalizeBrandName(brand)));
  return `AND (
    lower(btrim(COALESCE(brand, ''))) LIKE 'leilo%'
    OR lower(regexp_replace(btrim(COALESCE(brand, '')), '[''’]', '', 'g')) IN (${slots.join(", ")})
  )`;
}

type BrandMeasures = {
  brand: string;
  dollars: number;
  tdp: { weight: number; value: number | null }[];
  dollarsPerStoreWeek: { weight: number; value: number | null }[];
  unitsPerStoreWeek: { weight: number; value: number | null }[];
};

function emptyMeasures(brand: string): BrandMeasures {
  return { brand, dollars: 0, tdp: [], dollarsPerStoreWeek: [], unitsPerStoreWeek: [] };
}

function emptySummary() {
  return { inViewDollars: 0, inViewUnits: 0, leiloDollars: 0, competitorDollars: 0, heldOut: 0 };
}

function bind(params: unknown[], value: unknown) {
  params.push(value);
  return `$${params.length}`;
}

function isReport(value: string): value is SpinsReportKind {
  return SPINS_REPORT_KINDS.includes(value as SpinsReportKind);
}

function isWeeks(value: number): value is SpinsPeriodWeeks {
  return SPINS_PERIOD_WEEKS.includes(value as SpinsPeriodWeeks);
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function first(value: unknown) {
  return asRows(value)[0] ?? {};
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}
