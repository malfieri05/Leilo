import { isUuid } from "@/lib/directory/params";
import { cleanReason, isStillHidden, type HiddenRecord, type HideKind, type SavedHide } from "@/lib/reps/hidden";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";

/**
 * Reads and writes `my_accounts_hidden`. Every query is limited to `owner_email`, which the caller takes from the
 * session and never from the browser. Nothing here is cached: the list differs per person.
 */

export type Run = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export type HideResult = { ok: true } | { ok: false; message: string };

const KINDS: readonly HideKind[] = ["location", "account"];

const text = (value: unknown) => (value == null || value === "" ? null : String(value));

/**
 * What this person has hidden now, newest first. Anything with a paid order dated after the hide day, or a paid order
 * added to ARK after the hide (`order_arrivals`), is back on their lists.
 */
export async function readHidden(run: Run, email: string, today: string, organizationId: string): Promise<HiddenRecord[]> {
  const rows = await run(
    `WITH RECURSIVE mine AS (
       SELECT kind, company_id, reason, hidden_on, hidden_at FROM my_accounts_hidden WHERE owner_email = $1
     ),
     members AS (
       SELECT kind, company_id, company_id AS id, 0 AS n FROM mine
       UNION
       SELECT m.kind, m.company_id, a.id, m.n + 1
         FROM members m JOIN accounts a ON a.organization_id = $3::uuid AND a.parent_account_id = m.id
        WHERE m.kind = 'account' AND m.n < 8
     ),
     newest AS (
       SELECT m.kind, m.company_id,
              MAX(o.ship_date) AS day,
              COALESCE(bool_or(arrived.added_at > mine.hidden_at), false) AS added_since
         FROM members m
         JOIN mine ON mine.kind = m.kind AND mine.company_id = m.company_id
         JOIN orders o ON o.organization_id = $3::uuid AND o.account_id = m.id
         LEFT JOIN order_arrivals arrived ON arrived.order_id = o.id
        -- Only orders the lists can show: paid, dated, and not in the future. A late report dated earlier still counts
        -- through added_since.
        WHERE ${hubspotRetailerPaidSql("o")} AND COALESCE(o.revenue, 0) > 0 AND o.ship_date <= $2::date
        GROUP BY 1, 2
     )
     SELECT mine.kind, mine.company_id::text AS id, a.name, NULLIF(a.state_code, '') AS state,
            NULLIF(btrim(a.owner_name), '') AS owner, mine.reason, mine.hidden_on::text AS hidden_on, newest.day::text AS newest_order,
            COALESCE(newest.added_since, false) AS added_since,
            ARRAY(SELECT DISTINCT m.id::text FROM members m
                   WHERE m.kind = mine.kind AND m.company_id = mine.company_id) AS members
       FROM mine
       JOIN accounts a ON a.organization_id = $3::uuid AND a.id = mine.company_id
       LEFT JOIN newest ON newest.kind = mine.kind AND newest.company_id = mine.company_id
      ORDER BY mine.hidden_at DESC, a.name`,
    [email, today, organizationId],
  );
  return rows
    .map(
      (row): SavedHide => ({
        kind: row.kind === "account" ? "account" : "location",
        id: String(row.id),
        name: text(row.name) ?? "Unnamed company",
        state: text(row.state),
        owner: text(row.owner),
        reason: text(row.reason),
        hiddenOn: String(row.hidden_on).slice(0, 10),
        newestOrder: text(row.newest_order)?.slice(0, 10) ?? null,
        addedSince: row.added_since === true,
        members: Array.isArray(row.members) ? row.members.map(String) : [],
      }),
    )
    .filter(isStillHidden)
    .map(({ kind, id, name, state, owner, reason, hiddenOn, members }) => ({ kind, id, name, state, owner, reason, hiddenOn, members }));
}

function target(input: { kind: unknown; id: unknown }) {
  const kind = KINDS.find((value) => value === input.kind);
  return kind && typeof input.id === "string" && isUuid(input.id) ? { kind, id: input.id } : null;
}

/** Hides one location or account. Hiding it again starts over from today, with the new reason. */
export async function hideRecord(run: Run, email: string, input: { kind: unknown; id: unknown; reason: unknown }): Promise<HideResult> {
  const record = target(input);
  if (!record) return { ok: false, message: "That record was not found." };
  const rows = await run(
    `INSERT INTO my_accounts_hidden (owner_email, kind, company_id, reason, hidden_on, hidden_at)
     SELECT $1::text, $2::text, a.id, $4::text, (now() AT TIME ZONE 'America/Los_Angeles')::date, now()
       FROM accounts a WHERE a.id = $3::uuid
     ON CONFLICT (owner_email, kind, company_id)
     DO UPDATE SET reason = EXCLUDED.reason, hidden_on = EXCLUDED.hidden_on, hidden_at = EXCLUDED.hidden_at
     RETURNING company_id`,
    [email, record.kind, record.id, cleanReason(input.reason)],
  );
  return rows.length ? { ok: true } : { ok: false, message: "That record was not found." };
}

export async function restoreRecord(run: Run, email: string, input: { kind: unknown; id: unknown }): Promise<HideResult> {
  const record = target(input);
  if (!record) return { ok: false, message: "That record was not found." };
  await run(`DELETE FROM my_accounts_hidden WHERE owner_email = $1 AND kind = $2 AND company_id = $3::uuid`, [
    email,
    record.kind,
    record.id,
  ]);
  return { ok: true };
}
