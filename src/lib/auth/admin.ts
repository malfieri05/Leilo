import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { NOT_ADMIN } from "@/lib/users/rules";

/** Read from the invite list every time, so turning admin off works at once. */
export async function isAdminEmail(email: string) {
  const sql = getSql();
  if (!sql) return false;
  await ensureSchema();
  const rows = await sql`SELECT 1 AS ok FROM access_emails WHERE email = ${normalizedEmail(email)} AND my_accounts_admin LIMIT 1`;
  return rows.length > 0;
}

/** The signed-in admin's email. Every admin-only page and Server Action starts with this. */
export async function requireAdmin(): Promise<{ email: string } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to continue." };
  if (!(await isAdminEmail(user.email))) return { error: NOT_ADMIN };
  return { email: normalizedEmail(user.email) };
}
