import { ensureSchema, getSql } from "@/lib/db";

/** Removing someone takes effect within this time on a running server. */
const INVITED_TTL_MS = 60_000;

const invitedUntil = new Map<string, number>();

export function normalizedEmail(email: string) {
  return email.trim().toLowerCase();
}

/**
 * True only for emails in access_emails. Neon Auth creates a user for any Google account,
 * so a valid session alone does not mean the person was invited.
 */
export async function isInvitedEmail(email: string, lookup = lookupInvite, now = Date.now()) {
  const address = normalizedEmail(email);
  if (!address) return false;
  if ((invitedUntil.get(address) ?? 0) > now) return true;
  const invited = await lookup(address);
  if (invited) invitedUntil.set(address, now + INVITED_TTL_MS);
  else invitedUntil.delete(address);
  return invited;
}

/** After a removal, so this server stops letting them in now. Other running servers follow within a minute. */
export function forgetInvite(email: string) {
  invitedUntil.delete(normalizedEmail(email));
}

async function lookupInvite(address: string) {
  const sql = getSql();
  if (!sql) return false;
  await ensureSchema();
  const rows = await sql`SELECT 1 AS ok FROM access_emails WHERE email = ${address} LIMIT 1`;
  return rows.length > 0;
}
