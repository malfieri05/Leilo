/**
 * One-time update (Dec 26, 2026) for a database whose goals were seeded before "Average revenue per location" was split
 * in two. The seed only adds missing rows, so it cannot rename a goal that exists. This does, through the same logged
 * path as Edit mode (`editGoals`), so each change shows in the page's change history:
 *
 * 1. Adds "Revenue per customer" (goal $1,619) to "Customers, PODs and revenue per location", if it is not there yet.
 *    The seed adds it too on the first page load after a deploy; whichever comes first, it is added once.
 * 2. Renames "Average revenue per location" to "Avg store run rate", only if the name is still the seeded one.
 * 3. Moves "Revenue per customer" to just before it in that section, if both are there, in the same change as 1 or 2.
 *
 * Run it once, after the deploy (before it, the old code would show a goal it has no metric for).
 *
 * Nothing else is read or written: no goal value, growth, quarter target or note is touched, and a goal someone renamed,
 * archived or deleted is left alone. Without --yes it only says what it would do.
 *
 *   npx tsx --env-file=<env file> scripts/goals/split-revenue-per-location.mts [--yes --host <database name>]
 */
import { getSql, leiloOrganizationId } from "@/lib/db";
import { seedId, seedRows } from "@/lib/goals/seed";
import { editGoals, type Edit } from "@/lib/goals/store";

const OLD_NAME = "Average revenue per location";
const NEW_NAME = "Avg store run rate";
const ACTOR = "ARK one-time update (Dec 26, 2026)";

const args = process.argv.slice(2);
const option = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const database = new URL(url).host.split(".")[0].replace(/-pooler$/, "");
const writing = args.includes("--yes");
if (writing && option("--host") !== database) throw new Error(`This would write to ${database}. Add --host ${database} if that is right. Nothing was changed.`);

const sql = getSql()!;
const organizationId = await leiloOrganizationId(sql);
const rpcId = seedId("rev-per-customer");
const runRateId = seedId("avg-rev");
const sectionId = seedId("section/overall/company-customers");
const seeded = seedRows();
const rpcRow = seeded.goals.find((row) => row.id === rpcId)!;

// A row with this ID that was deleted on the page stays deleted: the plan below does not list deleted rows.
const [{ exists }] = await sql`SELECT EXISTS (SELECT 1 FROM goals WHERE id = ${rpcId}) AS exists`;
const notes: string[] = [];

const result = await editGoals(sql, organizationId, ACTOR, (plan) => {
  const edits: Edit[] = [];
  const said: string[] = [];
  const section = plan.sections.find((item) => item.id === sectionId);
  if (!exists) {
    const { id, ...columns } = rpcRow;
    edits.push({ table: "goals", key: { id }, set: { ...columns, organization_id: organizationId, quarter_targets: null } });
    said.push(`added "${rpcRow.name}"`);
  } else if (!plan.goals.some((goal) => goal.id === rpcId)) {
    notes.push(`"${rpcRow.name}" was deleted on the page; left deleted.`);
  }

  const runRate = plan.goals.find((goal) => goal.id === runRateId);
  if (!runRate) notes.push(`"${OLD_NAME}" is not on the page (deleted); nothing to rename.`);
  else if (runRate.name === OLD_NAME) {
    edits.push({ table: "goals", key: { id: runRateId }, set: { name: NEW_NAME } });
    said.push(`renamed "${OLD_NAME}" to "${NEW_NAME}"`);
  } else notes.push(`The run-rate goal is named "${runRate.name}" (not the seeded name), so it was not renamed.`);

  // The order: the section's goals as they are, with the new goal moved to just before the run rate. Only alongside the
  // add or the rename, so a later run never undoes a move someone made on the page.
  const first = said.length > 0;
  const here = plan.placements.filter((row) => row.sectionId === sectionId).map((row) => row.goalId);
  const order = here.filter((id) => id !== rpcId);
  const hasRpc = here.includes(rpcId) || (!exists && section != null);
  const at = order.indexOf(runRateId);
  if (first && hasRpc && at >= 0 && here[here.indexOf(runRateId) - 1] !== rpcId) {
    order.splice(at, 0, rpcId);
    order.forEach((id, position) => edits.push({ table: "goal_placements", key: { goal_id: id, section_id: sectionId }, set: { position } }));
    said.push(`placed "${rpcRow.name}" before the run rate`);
  } else if (!exists && section) {
    edits.push({ table: "goal_placements", key: { goal_id: rpcId, section_id: sectionId }, set: { position: here.length } });
  }
  const summary = said.length ? `Split average revenue per location: ${said.join("; ")}` : "Nothing to change";
  // Without --yes nothing is saved: an empty change commits nothing.
  return { action: "goal", summary, edits: writing ? edits : [], planned: edits.length };
});

console.log(`Database: ${database}`);
console.log(result.change.summary);
for (const note of notes) console.log(`Note: ${note}`);
if (!writing) console.log(result.change.planned ? `Would make ${result.change.planned} row changes. Add --yes --host ${database} to save.` : "Nothing would change.");
else console.log(result.logId ? `Saved as change ${result.logId} in the goal change history.` : "Nothing changed.");
