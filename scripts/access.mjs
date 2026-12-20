// Manage who may sign in. Uses DATABASE_URL from the env file you pass:
//   node --env-file=.env.local scripts/access.mjs list
//   node --env-file=.env.local scripts/access.mjs add person@example.com
//   node --env-file=.env.local scripts/access.mjs remove person@example.com
import { neon } from "@neondatabase/serverless";

const [action, rawEmail] = process.argv.slice(2);
const email = (rawEmail ?? "").trim().toLowerCase();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const sql = neon(url);
console.log(`Database: ${new URL(url).hostname.split(".")[0]}`);

if (action === "list") {
  const rows = await sql`SELECT email FROM access_emails ORDER BY email`;
  console.log(rows.map((row) => row.email).join("\n") || "Nobody is invited.");
} else if ((action === "add" || action === "remove") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  const rows =
    action === "add"
      ? await sql`INSERT INTO access_emails (email) VALUES (${email}) ON CONFLICT (email) DO NOTHING RETURNING email`
      : await sql`DELETE FROM access_emails WHERE email = ${email} RETURNING email`;
  console.log(rows.length ? `${action === "add" ? "Added" : "Removed"} ${email}.` : "No change.");
} else {
  console.error("Use: list, add <email>, or remove <email>.");
  process.exitCode = 1;
}
