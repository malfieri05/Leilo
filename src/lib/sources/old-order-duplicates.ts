import type { Sql } from "@/lib/db";
import { findOldDuplicates, type DuplicateCandidate } from "@/lib/sources/hubspot-old-direct";
import { hubspotOrderPrefix } from "@/lib/sources/hubspot-sales-segment";
import type { LineDraft, OrderDraft } from "@/lib/sources/types";

/**
 * Old #FL- and Airgoods-numbered Direct orders that look like a sale ARK already has (`findOldDuplicates`).
 *
 * Such an order is saved in `orders` at $0 with no lines, the way a cancelled order is, so no total, count or unit
 * figure anywhere can include it. Its real amount and lines are in `old_order_duplicates` until a person chooses:
 * Keep puts them back on the order, Exclude leaves it at $0. A choice is never changed by a sync.
 */
export type OldOrderChoice = "keep" | "exclude";

export type SavedOrder = DuplicateCandidate & { savedRevenue: number };
export type SavedFlag = { externalId: string; matchExternalId: string; choice: OldOrderChoice | null };

export type HoldPlan = {
  /** Flags to add or bring up to date. `lines` null: take them from the order as saved. */
  flags: { externalId: string; matchExternalId: string; revenue: number; lines: LineDraft[] | null }[];
  /** The drafts to save. Held ones are at $0 with no lines. */
  orders: OrderDraft[];
  /** Orders already saved, not in this sync, that must go to $0. */
  zero: string[];
  /** Orders already saved, not in this sync, that must get their amount and lines back. */
  restore: string[];
  /** Flags that no longer apply: the orders stopped matching before anyone chose. */
  clear: string[];
};

/**
 * What one save has to change. Works on every old order each time, not only on the ones being saved, so a `#B-` order
 * that arrives later flags an old order too, and a sync cut off halfway is put right by the next one.
 */
export function planHold(input: {
  drafts: readonly OrderDraft[];
  savedOld: readonly SavedOrder[];
  savedB: readonly DuplicateCandidate[];
  flags: readonly SavedFlag[];
}): HoldPlan {
  const savedIds = new Set(input.savedOld.map((order) => order.externalId));
  // An old order is added only once it is paid. After that every change reaches ARK, also a drop to $0.
  const drafts = input.drafts.filter((draft) => !draft.oldDirect || savedIds.has(draft.externalId) || Number(draft.revenue) > 0);
  const draftById = new Map(drafts.map((draft) => [draft.externalId, draft]));

  const old = new Map<string, DuplicateCandidate>(input.savedOld.map((order) => [order.externalId, order]));
  const b = new Map(input.savedB.map((order) => [order.externalId, order]));
  for (const draft of drafts) {
    if (draft.oldDirect) old.set(draft.externalId, candidate(draft));
    else if (hubspotOrderPrefix(draft.hubspotOrderName) === "B") b.set(draft.externalId, candidate(draft));
  }

  const flagById = new Map(input.flags.map((flag) => [flag.externalId, flag]));
  const kept = new Set(input.flags.filter((flag) => flag.choice === "keep").map((flag) => flag.externalId));
  const matches = findOldDuplicates([...old.values()], [...b.values()], kept);
  const plan: HoldPlan = { flags: [], orders: [], zero: [], restore: [], clear: [] };
  const held = new Set<string>();

  for (const [id, order] of old) {
    const flag = flagById.get(id);
    const draft = draftById.get(id);
    const match = matches.get(id)?.externalId;
    // Once chosen, the flag and its match stay as they were when the person chose.
    const matchExternalId = flag?.choice ? flag.matchExternalId : match;
    if (matchExternalId && flag?.choice !== "keep") held.add(id);
    if (matchExternalId && (draft || flag?.matchExternalId !== matchExternalId)) {
      plan.flags.push({
        externalId: id,
        matchExternalId,
        revenue: order.revenue,
        lines: draft ? draft.lines : null,
      });
    }
    if (flag && !matchExternalId) plan.clear.push(id);
    if (draft) continue;
    const savedRevenue = (order as SavedOrder).savedRevenue;
    if (held.has(id) && savedRevenue !== 0) plan.zero.push(id);
    if (!held.has(id) && flag && savedRevenue !== order.revenue) plan.restore.push(id);
  }
  plan.orders = drafts.map((draft) => (held.has(draft.externalId) ? { ...draft, revenue: 0, lines: [] } : draft));
  return plan;
}

function candidate(draft: OrderDraft): DuplicateCandidate {
  return {
    externalId: draft.externalId,
    name: draft.hubspotOrderName ?? "",
    companyId: draft.accountExternalId,
    revenue: Number(draft.revenue ?? 0),
    shipDate: draft.shipDate,
  };
}

/** Only orders the rule in hubspot-old-direct.ts accepted are ever saved under these names. */
const OLD_NAME = "o.hubspot_order_name ~ '^(#FL-[0-9]{4}|[AS][0-9]{6})$' AND o.tags !~* '\\m(reprally|faire)\\M'";

/**
 * Flags possible duplicates and returns the orders to save, with held ones at $0. Every HubSpot save calls this first,
 * and `settleOldOrderChoices` after its orders and lines are written. Only a save with an old order or a `#B-` order in
 * it can change a flag.
 */
export async function holdOldDuplicates(sql: Sql, organizationId: string, drafts: OrderDraft[]): Promise<OrderDraft[]> {
  if (!drafts.some((draft) => draft.oldDirect || hubspotOrderPrefix(draft.hubspotOrderName) === "B")) return drafts;
  const oldRows = await sql.query(
    `SELECT o.external_id, o.hubspot_order_name AS name, a.external_id AS company_id, o.ship_date::text AS ship_date,
            COALESCE(o.revenue, 0)::float AS saved_revenue, COALESCE(d.revenue, o.revenue, 0)::float AS revenue,
            d.match_external_id, d.choice
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       LEFT JOIN old_order_duplicates d ON d.organization_id = o.organization_id AND d.external_id = o.external_id
      WHERE o.organization_id = $1 AND o.source = 'hubspot' AND ${OLD_NAME}`,
    [organizationId],
  );
  const savedOld = oldRows.map((row) => ({ ...toCandidate(row), savedRevenue: Number(row.saved_revenue) }));
  if (!savedOld.length && !drafts.some((draft) => draft.oldDirect)) return drafts;

  const companies = [...savedOld.map((order) => order.companyId), ...drafts.map((draft) => (draft.oldDirect ? draft.accountExternalId : null))];
  const bRows = await sql.query(
    `SELECT o.external_id, o.hubspot_order_name AS name, a.external_id AS company_id, o.ship_date::text AS ship_date,
            o.revenue::float AS revenue
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
      WHERE o.organization_id = $1 AND o.source = 'hubspot' AND o.hubspot_order_name ~* '^#?B-' AND o.revenue > 0
        AND a.external_id = ANY($2)`,
    [organizationId, [...new Set(companies.filter(Boolean))]],
  );
  const plan = planHold({
    drafts,
    savedOld,
    savedB: bRows.map(toCandidate),
    flags: oldRows
      .filter((row) => row.match_external_id)
      .map((row) => ({
        externalId: String(row.external_id),
        matchExternalId: String(row.match_external_id),
        choice: (row.choice as OldOrderChoice | null) ?? null,
      })),
  });

  // The real amount and lines are saved here before anything sets the order to $0.
  const steps = [
    ...plan.flags.map((flag) =>
      sql.query(
        `INSERT INTO old_order_duplicates (organization_id, external_id, match_external_id, revenue, lines)
         SELECT $1::uuid, $2::text, $3::text, $4::numeric, COALESCE($5::jsonb, ${savedLinesSql})
         ON CONFLICT (organization_id, external_id) DO UPDATE SET
           match_external_id = EXCLUDED.match_external_id,
           revenue = EXCLUDED.revenue,
           -- Taken from the order only when the flag is new: a held order has no lines of its own.
           lines = CASE WHEN $5::jsonb IS NULL THEN old_order_duplicates.lines ELSE EXCLUDED.lines END`,
        [organizationId, flag.externalId, flag.matchExternalId, flag.revenue, flag.lines ? JSON.stringify(flag.lines) : null],
      ),
    ),
    ...plan.zero.flatMap((id) => zeroOrder(sql, organizationId, id)),
    ...plan.restore.flatMap((id) => restoreOrder(sql, organizationId, id)),
    ...plan.clear.map((id) =>
      sql.query(`DELETE FROM old_order_duplicates WHERE organization_id = $1 AND external_id = $2 AND choice IS NULL`, [
        organizationId,
        id,
      ]),
    ),
  ];
  if (steps.length) await sql.transaction(steps);
  return plan.orders;
}

/**
 * After a save: a choice made while it was writing wins. Keep gets its amount and lines back, anything else held goes
 * back to $0. Without this, a Keep between the order and its lines would leave the amount with no units.
 */
export async function settleOldOrderChoices(sql: Sql, organizationId: string, drafts: readonly OrderDraft[]) {
  const ids = drafts.filter((draft) => draft.oldDirect).map((draft) => draft.externalId);
  if (!ids.length) return;
  const rows = await sql.query(
    `SELECT d.external_id, d.choice
       FROM old_order_duplicates d
       JOIN orders o ON o.organization_id = d.organization_id AND o.source = 'hubspot' AND o.external_id = d.external_id
      WHERE d.organization_id = $1 AND d.external_id = ANY($2)
        AND CASE WHEN d.choice = 'keep'
              THEN o.revenue IS DISTINCT FROM d.revenue
                OR (jsonb_array_length(d.lines) > 0 AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id = o.id))
              ELSE o.revenue <> 0 END`,
    [organizationId, ids],
  );
  const steps = rows.flatMap((row) => (row.choice === "keep" ? restoreOrder : zeroOrder)(sql, organizationId, String(row.external_id)));
  if (steps.length) await sql.transaction(steps);
}

const savedLinesSql = `(
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'sku', l.sku, 'productType', l.product_type, 'quantity', l.quantity, 'revenue', l.revenue,
    'casesOrdered', l.cases_ordered, 'casesShipped', l.cases_shipped, 'lineName', l.line_name, 'linePipeline', l.line_pipeline
  )), '[]'::jsonb)
  FROM order_lines l JOIN orders o ON o.id = l.order_id
  WHERE o.organization_id = $1 AND o.source = 'hubspot' AND o.external_id = $2
)`;

const ONE_ORDER = "o.organization_id = $1 AND o.source = 'hubspot' AND o.external_id = $2";
/** Every change below needs the flag: it holds the only copy of the amount and lines. Without one, nothing is touched. */
const FLAGGED = `${ONE_ORDER} AND EXISTS (
  SELECT 1 FROM old_order_duplicates d WHERE d.organization_id = o.organization_id AND d.external_id = o.external_id`;
const HELD = `${FLAGGED} AND d.choice IS DISTINCT FROM 'keep')`;

function clearLines(sql: Sql, organizationId: string, id: string, where: string) {
  return sql.query(`DELETE FROM order_lines WHERE order_id IN (SELECT o.id FROM orders o WHERE ${where})`, [organizationId, id]);
}

function zeroOrder(sql: Sql, organizationId: string, id: string) {
  return [
    sql.query(`UPDATE orders o SET revenue = 0, updated_at = now() WHERE ${HELD}`, [organizationId, id]),
    clearLines(sql, organizationId, id, HELD),
  ];
}

function restoreOrder(sql: Sql, organizationId: string, id: string) {
  return [
    sql.query(
      `UPDATE orders o SET revenue = d.revenue, updated_at = now()
         FROM old_order_duplicates d
        WHERE ${ONE_ORDER} AND d.organization_id = o.organization_id AND d.external_id = o.external_id`,
      [organizationId, id],
    ),
    clearLines(sql, organizationId, id, `${FLAGGED})`),
    sql.query(
      `INSERT INTO order_lines (order_id, sku, product_type, quantity, revenue, cases_ordered, cases_shipped, line_name, line_pipeline)
       SELECT o.id, l."sku", l."productType", l."quantity", l."revenue", l."casesOrdered", l."casesShipped", l."lineName", l."linePipeline"
         FROM orders o
         JOIN old_order_duplicates d ON d.organization_id = o.organization_id AND d.external_id = o.external_id
        CROSS JOIN LATERAL jsonb_to_recordset(d.lines) AS l(
          "sku" text, "productType" text, "quantity" numeric, "revenue" numeric,
          "casesOrdered" numeric, "casesShipped" numeric, "lineName" text, "linePipeline" text)
        WHERE ${ONE_ORDER}
          -- The same empty lines every other save leaves out.
          AND (l."sku" <> '' OR l."productType" <> '' OR l."quantity" IS NOT NULL OR l."revenue" IS NOT NULL
            OR l."casesOrdered" IS NOT NULL OR l."casesShipped" IS NOT NULL)`,
      [organizationId, id],
    ),
  ];
}

/** Saves a person's choice and applies it to the order. False when the order is not on the list. */
export async function saveOldOrderChoice(
  sql: Sql,
  organizationId: string,
  input: { externalId: string; choice: OldOrderChoice; by: string },
) {
  const [saved] = await sql.transaction([
    sql.query(
      `UPDATE old_order_duplicates SET choice = $3, chosen_by = $4, chosen_at = now()
        WHERE organization_id = $1 AND external_id = $2
        RETURNING external_id`,
      [organizationId, input.externalId, input.choice, input.by],
    ),
    ...(input.choice === "keep" ? restoreOrder : zeroOrder)(sql, organizationId, input.externalId),
  ]);
  return (saved as unknown[]).length > 0;
}

export type OldOrderDuplicate = {
  externalId: string;
  orderNumber: string;
  orderObjectId: string | null;
  date: string | null;
  companyName: string;
  companyId: string | null;
  amount: number;
  matchNumber: string;
  matchObjectId: string | null;
  matchDate: string | null;
  matchAmount: number | null;
  choice: OldOrderChoice | null;
  chosenBy: string | null;
  chosenAt: string | null;
  /** Excluded, but the order it matched is no longer paid or no longer in ARK, so neither one counts now. */
  checkAgain: boolean;
};

/** Waiting for a choice, or for a second look at one. */
export function needsLook(row: Pick<OldOrderDuplicate, "choice" | "checkAgain">) {
  return !row.choice || row.checkAgain;
}

/** Every flagged order, the ones waiting for a choice first. Read live: it changes when someone chooses. */
export async function listOldOrderDuplicates(sql: Sql, organizationId: string): Promise<OldOrderDuplicate[]> {
  const rows = await sql.query(
    `SELECT d.external_id, o.hubspot_order_name AS order_number, o.hubspot_object_id AS object_id, o.ship_date::text AS date,
            a.name AS company_name, a.external_id AS company_id, d.revenue::float AS amount,
            m.hubspot_order_name AS match_number, m.hubspot_object_id AS match_object_id, m.ship_date::text AS match_date,
            COALESCE(md.revenue, m.revenue)::float AS match_amount, d.choice, d.chosen_by, d.chosen_at
       FROM old_order_duplicates d
       JOIN orders o ON o.organization_id = d.organization_id AND o.source = 'hubspot' AND o.external_id = d.external_id
       LEFT JOIN accounts a ON a.id = o.account_id
       LEFT JOIN orders m ON m.organization_id = d.organization_id AND m.source = 'hubspot' AND m.external_id = d.match_external_id
       LEFT JOIN old_order_duplicates md ON md.organization_id = d.organization_id AND md.external_id = d.match_external_id
      WHERE d.organization_id = $1
      ORDER BY (d.choice IS NOT NULL), o.ship_date, o.hubspot_order_name`,
    [organizationId],
  );
  const text = (value: unknown) => (value == null || value === "" ? null : String(value));
  return rows.map((row) => ({
    externalId: String(row.external_id),
    orderNumber: text(row.order_number) ?? "No number",
    orderObjectId: text(row.object_id),
    date: text(row.date),
    companyName: text(row.company_name) ?? "No company",
    companyId: text(row.company_id),
    amount: Number(row.amount),
    matchNumber: text(row.match_number) ?? "No longer in ARK",
    matchObjectId: text(row.match_object_id),
    matchDate: text(row.match_date),
    matchAmount: row.match_amount == null ? null : Number(row.match_amount),
    choice: (row.choice as OldOrderChoice | null) ?? null,
    chosenBy: text(row.chosen_by),
    chosenAt: row.chosen_at ? new Date(row.chosen_at as string | Date).toISOString() : null,
    checkAgain: row.choice === "exclude" && !(Number(row.match_amount ?? 0) > 0),
  }));
}

/** Added to the sync message while an order needs a person. */
export async function waitingOldDuplicatesNote(sql: Sql, organizationId: string) {
  const rows = (await listOldOrderDuplicates(sql, organizationId)).filter(needsLook);
  const names = (list: OldOrderDuplicate[]) => list.map((row) => `${row.orderNumber} (${row.matchNumber})`).join(", ");
  const waiting = rows.filter((row) => !row.checkAgain);
  const again = rows.filter((row) => row.checkAgain);
  return [
    waiting.length ? ` Possible duplicate old orders not counted until someone chooses Keep or Exclude: ${names(waiting)}.` : "",
    again.length ? ` Excluded old orders to check again, because the order they matched no longer counts: ${names(again)}.` : "",
  ].join("");
}

function toCandidate(row: Record<string, unknown>): DuplicateCandidate {
  return {
    externalId: String(row.external_id),
    name: String(row.name ?? ""),
    companyId: row.company_id == null ? null : String(row.company_id),
    revenue: Number(row.revenue),
    shipDate: row.ship_date == null ? null : String(row.ship_date),
  };
}
