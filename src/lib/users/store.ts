import type { Member } from "@/lib/users/rules";

/**
 * Reads and writes the invite list (`access_emails`) and its log (`access_log`). Every write is one statement that
 * locks the admins, checks the rules in rules.ts again, makes the change and logs it, so two admins acting at the same
 * moment can never leave the list without an admin.
 */

export type Run = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export type Person = Member & {
  name: string | null;
  ownerId: string | null;
  addedAt: string;
  /** From the Google account record, which outlives the session. Null when they never signed in. */
  lastSignIn: string | null;
};

export type LogEntry = { id: string; at: string; actor: string; action: string; target: string; detail: string | null };

export async function readPeople(run: Run): Promise<Person[]> {
  const rows = await run(`
    SELECT e.email, e.created_at, e.my_accounts_admin, e.hubspot_owner_id, u.name,
      GREATEST(
        (SELECT MAX(s."createdAt") FROM neon_auth.session s WHERE s."userId" = u.id),
        (SELECT MAX(a."updatedAt") FROM neon_auth.account a WHERE a."userId" = u.id AND a."providerId" = 'google')
      ) AS last_sign_in
    FROM access_emails e
    LEFT JOIN neon_auth."user" u ON LOWER(u.email) = e.email
    ORDER BY e.my_accounts_admin DESC, e.email`);
  return rows.map((row) => ({
    email: String(row.email),
    name: typeof row.name === "string" && !row.name.includes("@") ? row.name : null,
    admin: row.my_accounts_admin === true,
    ownerId: typeof row.hubspot_owner_id === "string" ? row.hubspot_owner_id : null,
    addedAt: iso(row.created_at) ?? "",
    lastSignIn: iso(row.last_sign_in),
  }));
}

export async function readLog(run: Run, limit = 50): Promise<LogEntry[]> {
  const rows = await run(`SELECT id, at, actor, action, target, detail FROM access_log ORDER BY id DESC LIMIT $1`, [limit]);
  return rows.map((row) => ({
    id: String(row.id),
    at: iso(row.at) ?? "",
    actor: String(row.actor),
    action: String(row.action),
    target: String(row.target),
    detail: typeof row.detail === "string" ? row.detail : null,
  }));
}

const ADMINS = `admins AS MATERIALIZED (
  SELECT email FROM access_emails WHERE my_accounts_admin ORDER BY email FOR UPDATE
)`;
const ACTOR_IS_ADMIN = `EXISTS (SELECT 1 FROM admins WHERE email = $1::text)`;
/** For a change that takes admin away: never your own, and never the last one. */
const ADMIN_STAYS = `($2::text <> $1::text AND EXISTS (SELECT 1 FROM admins WHERE email <> $2::text))`;

function logged(from: string, action: string, detail: string) {
  return `logged AS (
    INSERT INTO access_log (actor, action, target, detail) SELECT $1::text, ${action}, email, ${detail} FROM ${from}
  )`;
}

/**
 * Adds someone, and gives them a verified sign-in record. Neon Auth will not attach a Google login to an unverified
 * record (error=account_not_linked), so without this the first sign-in could fail.
 */
export async function addPerson(
  run: Run,
  actor: string,
  person: { email: string; name: string | null; admin: boolean; ownerId: string | null; ownerName: string | null },
) {
  const rows = await run(
    `WITH ${ADMINS},
    added AS (
      INSERT INTO access_emails (email, my_accounts_admin, hubspot_owner_id)
      SELECT $2::text, $3::boolean, $4::text WHERE ${ACTOR_IS_ADMIN}
      ON CONFLICT (email) DO NOTHING RETURNING email
    ),
    verified AS (
      UPDATE neon_auth."user" u SET "emailVerified" = true, "updatedAt" = now()
      FROM added WHERE LOWER(u.email) = added.email
    ),
    created AS (
      INSERT INTO neon_auth."user" (name, email, "emailVerified", role)
      SELECT COALESCE($5::text, email), email, true, 'user' FROM added
      WHERE NOT EXISTS (SELECT 1 FROM neon_auth."user" u WHERE LOWER(u.email) = added.email)
    ),
    ${logged("added", "'invited'", "$6::text")}
    SELECT email FROM added`,
    [
      actor,
      person.email,
      person.admin,
      person.ownerId,
      person.name,
      [person.admin ? "Admin" : null, person.ownerName ? `HubSpot owner ${person.ownerName}` : null].filter(Boolean).join(", ") || null,
    ],
  );
  return rows.length > 0;
}

export async function removePerson(run: Run, actor: string, email: string) {
  const rows = await run(
    `WITH ${ADMINS},
    removed AS (
      DELETE FROM access_emails WHERE email = $2::text AND ${ACTOR_IS_ADMIN} AND ${ADMIN_STAYS} RETURNING email, my_accounts_admin
    ),
    ${logged("removed", "'removed'", "CASE WHEN my_accounts_admin THEN 'Was an admin' END")}
    SELECT email FROM removed`,
    [actor, email],
  );
  return rows.length > 0;
}

export async function setAdmin(run: Run, actor: string, email: string, on: boolean) {
  const rows = await run(
    `WITH ${ADMINS},
    changed AS (
      UPDATE access_emails SET my_accounts_admin = $3::boolean
      WHERE email = $2::text AND ${ACTOR_IS_ADMIN} AND ($3::boolean OR ${ADMIN_STAYS}) RETURNING email
    ),
    ${logged("changed", "CASE WHEN $3::boolean THEN 'admin on' ELSE 'admin off' END", "NULL")}
    SELECT email FROM changed`,
    [actor, email, on],
  );
  return rows.length > 0;
}

export async function setOwner(run: Run, actor: string, email: string, ownerId: string | null, ownerName: string | null) {
  const rows = await run(
    `WITH ${ADMINS},
    changed AS (
      UPDATE access_emails SET hubspot_owner_id = $3::text WHERE email = $2::text AND ${ACTOR_IS_ADMIN} RETURNING email
    ),
    ${logged("changed", "'owner'", "$4::text")}
    SELECT email FROM changed`,
    [actor, email, ownerId, ownerName ?? "Same email"],
  );
  return rows.length > 0;
}

export async function logInviteSent(run: Run, actor: string, email: string) {
  await run(`INSERT INTO access_log (actor, action, target) VALUES ($1, 'invite emailed', $2)`, [actor, email]);
}

function iso(value: unknown) {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
