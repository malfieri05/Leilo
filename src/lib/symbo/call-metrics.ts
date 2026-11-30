import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";

export type SymboWindow = "day" | "week" | "month";

export type SymboCallRow = {
  userId: string;
  label: string;
  calls: number;
};

export function symboUserLabels() {
  const raw = process.env.SYMBO_USER_LABELS?.trim();
  if (!raw) return {} as Record<string, string>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const labels: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.trim()) labels[key] = value.trim();
    }
    return labels;
  } catch {
    return {};
  }
}

export function isSymboCallEvent(eventType: string) {
  return /call:(completed|updated)/i.test(eventType);
}

export async function loadSymboCallCounts(): Promise<Record<SymboWindow, SymboCallRow[]>> {
  const empty = { day: [], week: [], month: [] };
  if (!hasDatabase()) return empty;
  const sql = getSql();
  if (!sql) return empty;
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const labels = symboUserLabels();
  const rows = (await sql.query(
    `SELECT
       COALESCE(NULLIF(btrim(symbo_user_id), ''), NULLIF(btrim(payload->>'user_id'), ''), 'unknown') AS user_id,
       COUNT(*) FILTER (WHERE received_at >= CURRENT_DATE)::int AS day_calls,
       COUNT(*) FILTER (WHERE received_at >= CURRENT_DATE - interval '7 days')::int AS week_calls,
       COUNT(*) FILTER (WHERE received_at >= CURRENT_DATE - interval '30 days')::int AS month_calls
     FROM symbo_webhook_events
     WHERE organization_id = $1
       AND event_type ~* 'call:(completed|updated)'
     GROUP BY 1
     ORDER BY month_calls DESC, user_id`,
    [organizationId],
  )) as { user_id: string; day_calls: number; week_calls: number; month_calls: number }[];
  if (!Array.isArray(rows)) return empty;
  const mapWindow = (key: "day_calls" | "week_calls" | "month_calls") =>
    rows
      .map((row) => ({
        userId: row.user_id,
        label: labels[row.user_id] || row.user_id,
        calls: Number(row[key] ?? 0),
      }))
      .filter((row) => row.calls > 0);
  return {
    day: mapWindow("day_calls"),
    week: mapWindow("week_calls"),
    month: mapWindow("month_calls"),
  };
}
