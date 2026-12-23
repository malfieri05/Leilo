import { ACCESS_PASS_TTL_MS } from "@/lib/auth/access-pass";
import { ensureSchema, getSql } from "@/lib/db";

/** Removing someone takes effect within this time on a running server, the same as the signed access pass. */
const INVITED_TTL_MS = ACCESS_PASS_TTL_MS;

/** `until`: when this yes stops counting (5 minutes after the database last confirmed it). */
export type Access = { invited: boolean; admin: boolean; until?: number };
type Lookup = (address: string) => Promise<Access | boolean>;

const accessUntil = new Map<string, { until: number; admin: boolean }>();

export function normalizedEmail(email: string) {
  return email.trim().toLowerCase();
}

/**
 * Whether the email is in access_emails, and whether it is an admin there. Neon Auth creates a user for any Google
 * account, so a valid session alone does not mean the person was invited. A yes is kept for a few minutes per server.
 */
export async function accessFor(email: string, lookup: Lookup = lookupAccess, now = Date.now()): Promise<Access> {
  const address = normalizedEmail(email);
  if (!address) return { invited: false, admin: false };
  const kept = accessUntil.get(address);
  if (kept && kept.until > now) return { invited: true, admin: kept.admin, until: kept.until };
  const found = await lookup(address);
  const access = typeof found === "boolean" ? { invited: found, admin: false } : found;
  if (!access.invited) {
    accessUntil.delete(address);
    return { invited: false, admin: false };
  }
  const until = now + INVITED_TTL_MS;
  accessUntil.set(address, { until, admin: access.admin });
  return { invited: true, admin: access.admin, until };
}

/** True only for emails in access_emails. */
export async function isInvitedEmail(email: string, lookup: Lookup = lookupAccess, now = Date.now()) {
  return (await accessFor(email, lookup, now)).invited;
}

/** After a removal, so this server stops letting them in now. Other running servers follow within a few minutes. */
export function forgetInvite(email: string) {
  accessUntil.delete(normalizedEmail(email));
}

async function lookupAccess(address: string): Promise<Access> {
  const sql = getSql();
  if (!sql) return { invited: false, admin: false };
  await ensureSchema();
  const rows = await sql`SELECT my_accounts_admin FROM access_emails WHERE email = ${address} LIMIT 1`;
  return { invited: rows.length > 0, admin: rows[0]?.my_accounts_admin === true };
}
