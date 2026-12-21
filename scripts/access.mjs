// Manage who may sign in. Uses DATABASE_URL from the env file you pass:
//   node --env-file=.env.local scripts/access.mjs list
//   node --env-file=.env.local scripts/access.mjs add person@example.com
//   node --env-file=.env.local scripts/access.mjs remove person@example.com
// My Accounts, for someone already invited:
//   node --env-file=.env.local scripts/access.mjs admin person@example.com        (open every rep's book)
//   node --env-file=.env.local scripts/access.mjs not-admin person@example.com
//   node --env-file=.env.local scripts/access.mjs owner person@example.com 12345  (their HubSpot owner id; leave it out to clear)
import { neon } from "@neondatabase/serverless";

const [action, rawEmail, ownerId = ""] = process.argv.slice(2);
const email = (rawEmail ?? "").trim().toLowerCase();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const sql = neon(url);
console.log(`Database: ${new URL(url).hostname.split(".")[0]}`);

if (action === "list") {
  const rows = await sql`SELECT email, my_accounts_admin, hubspot_owner_id FROM access_emails ORDER BY email`;
  const line = (row) => [row.email, row.my_accounts_admin && "admin", row.hubspot_owner_id && `owner ${row.hubspot_owner_id}`];
  console.log(rows.map((row) => line(row).filter(Boolean).join("  ")).join("\n") || "Nobody is invited.");
} else if (action === "admin" || action === "not-admin") {
  const rows = await sql`UPDATE access_emails SET my_accounts_admin = ${action === "admin"} WHERE email = ${email} RETURNING email`;
  console.log(rows.length ? `${email} is ${action === "admin" ? "now" : "no longer"} a My Accounts admin.` : "Not invited. Add them first.");
} else if (action === "owner" && /^\d*$/.test(ownerId)) {
  const rows = await sql`UPDATE access_emails SET hubspot_owner_id = ${ownerId || null} WHERE email = ${email} RETURNING email`;
  console.log(rows.length ? `${email} ${ownerId ? `opens HubSpot owner ${ownerId}` : "is matched by email again"}.` : "Not invited. Add them first.");
} else if ((action === "add" || action === "remove") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  const rows =
    action === "add"
      ? await sql`INSERT INTO access_emails (email) VALUES (${email}) ON CONFLICT (email) DO NOTHING RETURNING email`
      : await sql`DELETE FROM access_emails WHERE email = ${email} RETURNING email`;
  console.log(rows.length ? `${action === "add" ? "Added" : "Removed"} ${email}.` : "No change.");
} else {
  console.error("Use: list, add <email>, remove <email>, admin <email>, not-admin <email>, or owner <email> <id>.");
  process.exitCode = 1;
}
