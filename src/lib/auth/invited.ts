import { ensureSchema, getSql } from "@/lib/db";

function normalized(email: string) {
  return email.trim().toLowerCase();
}

/** True only for emails an admin invited, or the two seeded admin accounts. */
export async function isInvitedEmail(email: string) {
  const sql = getSql();
  if (!sql) return false;
  await ensureSchema();
  const rows = await sql`SELECT 1 AS ok FROM access_emails WHERE email = ${normalized(email)} LIMIT 1`;
  return rows.length > 0;
}

export async function grantInvite(email: string) {
  const sql = getSql();
  if (!sql) return;
  await ensureSchema();
  await sql`INSERT INTO access_emails (email) VALUES (${normalized(email)}) ON CONFLICT (email) DO NOTHING`;
}

export async function revokeInvite(email: string) {
  const sql = getSql();
  if (!sql) return;
  await ensureSchema();
  await sql`DELETE FROM access_emails WHERE email = ${normalized(email)}`;
}

/** Google creates a user for any account. Drop it when that email was never invited. */
export async function dropUninvitedUser(email: string) {
  const sql = getSql();
  if (!sql) return;
  const address = normalized(email);
  if (await isInvitedEmail(address)) return;
  await sql`DELETE FROM neon_auth.session WHERE "userId" IN (SELECT id FROM neon_auth."user" WHERE lower(email) = ${address})`;
  await sql`DELETE FROM neon_auth.account WHERE "userId" IN (SELECT id FROM neon_auth."user" WHERE lower(email) = ${address})`;
  await sql`DELETE FROM neon_auth."user" WHERE lower(email) = ${address}`;
}
