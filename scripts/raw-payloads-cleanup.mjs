/**
 * Removes unused rows from raw_payloads. Instructions: docs/raw-payloads-cleanup.md
 *
 *   check     Read-only. Counts what would go and checks the backup if one is set.
 *   delete    Deletes the unused rows in one transaction. Needs a matching backup and --confirm.
 *   compact   Returns the freed space to Neon. Locks raw_payloads while it runs. Needs --confirm.
 *   restore   Copies missing rows back from the backup. Needs --confirm.
 *
 * Uses CLEANUP_DATABASE_URL and CLEANUP_BACKUP_DATABASE_URL only, never the app's DATABASE_URL.
 */
import { pathToFileURL } from "node:url";

/** Only rows received before this are ever deleted. HubSpot stopped saving raw rows on Dec 3, 2026. */
export const CUTOFF = "2026-12-04T00:00:00Z";

/** Counts measured on Dec 20, 2026. Delete stops if the database no longer matches. */
export const EXPECTED = {
  "dsd sale": 12070,
  "hubspot reference": 194656,
  "hubspot sale, older copy": 161050,
  "kehe sale": 26705,
  "shopify sale, older copy": 48605,
  "spins category, extra row": 47408,
};

/**
 * Names each kind of row to delete. Anything not named here is kept.
 * Kept on purpose: newest Shopify and HubSpot order, one SPINS row per import, every row with a KEHE stock file.
 */
const CANDIDATES = `
  SELECT id, reason FROM (
    SELECT id, received_at,
      CASE
        WHEN source = 'shopify' AND kind = 'sale' AND external_id IS NOT NULL AND newest > 1 THEN 'shopify sale, older copy'
        WHEN source = 'hubspot' AND kind = 'sale' AND external_id IS NOT NULL AND newest > 1 THEN 'hubspot sale, older copy'
        WHEN source = 'hubspot' AND kind = 'reference' THEN 'hubspot reference'
        WHEN source = 'kehe' AND kind = 'sale' AND partner <> 'stock-status' THEN 'kehe sale'
        WHEN source = 'dsd' AND kind = 'sale' THEN 'dsd sale'
      END AS reason
    FROM (
      SELECT id, source, kind, partner, external_id, received_at,
        row_number() OVER (PARTITION BY organization_id, source, kind, external_id ORDER BY received_at DESC, id DESC) AS newest
      FROM raw_payloads
    ) ranked
    UNION ALL
    SELECT id, received_at, CASE WHEN pick > 1 THEN 'spins category, extra row' END
    FROM (
      SELECT id, received_at,
        row_number() OVER (
          PARTITION BY sync_run_id
          ORDER BY (COALESCE(payload->>'driveFile', '') <> '') DESC, received_at DESC, id DESC
        ) AS pick
      FROM raw_payloads
      WHERE source = 'spins' AND kind = 'category'
    ) spins
  ) named
  WHERE reason IS NOT NULL AND received_at < '${CUTOFF}'`;

/** Every answer the app reads from raw_payloads. These must be the same before and after the delete. */
const APP_READS = {
  "Shopify company per order": `
    SELECT count(*) AS n, md5(COALESCE(string_agg(md5(concat_ws('|', organization_id, external_id, company)), '' ORDER BY organization_id, external_id), '')) AS digest
    FROM (
      SELECT DISTINCT ON (organization_id, external_id) organization_id, external_id, payload #>> '{shipping_address,company}' AS company
      FROM raw_payloads WHERE source = 'shopify' AND kind = 'sale'
      ORDER BY organization_id, external_id, received_at DESC, id DESC
    ) x`,
  "HubSpot order IDs and names": `
    SELECT count(*) AS n, md5(COALESCE(string_agg(digest, '' ORDER BY digest), '')) AS digest
    FROM (
      SELECT DISTINCT md5(jsonb_build_array(organization_id, external_id, payload->'properties'->>'hs_external_order_id', payload->'properties'->>'hs_order_name')::text) AS digest
      FROM raw_payloads WHERE source = 'hubspot' AND kind = 'sale'
    ) x`,
  "SPINS file per import": `
    SELECT count(*) AS n, md5(COALESCE(string_agg(md5(concat_ws('|', sync_run_id, drive_file)), '' ORDER BY sync_run_id, drive_file), '')) AS digest
    FROM (
      SELECT DISTINCT sync_run_id, payload->>'driveFile' AS drive_file
      FROM raw_payloads WHERE kind = 'category' AND COALESCE(payload->>'driveFile', '') <> ''
    ) x`,
  "KEHE stock files": `
    SELECT count(*) AS n, md5(COALESCE(string_agg(id::text, '' ORDER BY id), '')) AS digest
    FROM raw_payloads WHERE source = 'kehe' AND partner = 'stock-status' AND payload ? 'fileId'`,
};

const INDEXES = ["raw_payloads_lookup_idx", "raw_payloads_sync_kind_idx", "raw_payloads_pkey"];
const MB = 1048576;
const mb = (bytes) => `${Math.round(Number(bytes) / MB)} MB`;

class Stop extends Error {}

async function rows(db, text, params) {
  return (await db.query(text, params)).rows;
}

async function inTransaction(db, begin, work) {
  await db.query(begin);
  try {
    const result = await work();
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

async function candidateSummary(db, from = `(${CANDIDATES}) c`) {
  const found = await rows(
    db,
    `SELECT reason, count(*) AS n, md5(string_agg(id::text, '' ORDER BY id)) AS digest FROM ${from} GROUP BY reason ORDER BY reason`,
  );
  return Object.fromEntries(found.map((row) => [row.reason, { n: Number(row.n), digest: row.digest }]));
}

/** The table as it would look after the delete. */
const AFTER_DELETE = `FROM (
  SELECT * FROM raw_payloads r WHERE NOT EXISTS (SELECT 1 FROM (${CANDIDATES}) c WHERE c.id = r.id)
) raw_payloads`;

async function appReads(db, { afterDelete = false } = {}) {
  const answers = {};
  for (const [name, query] of Object.entries(APP_READS)) {
    const [row] = await rows(db, afterDelete ? query.replace("FROM raw_payloads", AFTER_DELETE) : query);
    answers[name] = `${row.n} ${row.digest}`;
  }
  return answers;
}

const countsOf = (summary) => Object.fromEntries(Object.entries(summary).map(([reason, item]) => [reason, item.n]));

function differences(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => a[key] !== b[key]);
}

function requireExpected(summary, expected) {
  const counts = countsOf(summary);
  const changed = differences(counts, expected);
  if (changed.length > 0) {
    const detail = changed.map((key) => `${key}: expected ${expected[key] ?? 0}, found ${counts[key] ?? 0}`).join("; ");
    throw new Stop(`The rows to delete do not match the review (${detail}).`);
  }
}

async function requireNoSync(db) {
  const [row] = await rows(
    db,
    `SELECT count(*) AS n FROM sync_runs WHERE finished_at IS NULL AND started_at > now() - interval '2 hours'`,
  );
  if (Number(row.n) > 0) throw new Stop("A sync started in the last 2 hours and has not finished. Try again later.");
}

async function requireBackup(backup, summary) {
  if (!backup) throw new Stop("CLEANUP_BACKUP_DATABASE_URL is not set. Make the backup branch first.");
  const saved = await inTransaction(backup, "BEGIN READ ONLY", () => candidateSummary(backup));
  const flat = (item) => Object.fromEntries(Object.entries(item).map(([key, value]) => [key, `${value.n} ${value.digest}`]));
  const changed = differences(flat(summary), flat(saved));
  if (changed.length > 0) throw new Stop(`The backup does not hold the same rows (${changed.join(", ")}). Make a new backup.`);
}

async function sizes(db) {
  const [row] = await rows(
    db,
    `SELECT (SELECT sum(pg_database_size(oid)) FROM pg_database) AS used,
            pg_total_relation_size('raw_payloads') AS table_total,
            pg_indexes_size('raw_payloads') AS indexes,
            COALESCE((SELECT setting::bigint FROM pg_settings WHERE name = 'neon.max_cluster_size'), 0) AS limit_mb`,
  );
  return { used: Number(row.used), table: Number(row.table_total), indexes: Number(row.indexes), limitMb: Number(row.limit_mb) };
}

async function check({ live, backup, log, expected }) {
  await inTransaction(live, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", async () => {
    const size = await sizes(live);
    log(`raw_payloads: ${mb(size.table)}. All databases: ${mb(size.used)}${size.limitMb > 0 ? ` of ${size.limitMb} MB` : ""}.`);
    const summary = await candidateSummary(live);
    const [{ n: total }] = await rows(live, "SELECT count(*) AS n FROM raw_payloads");
    const removable = Object.values(summary).reduce((sum, item) => sum + item.n, 0);
    for (const [reason, item] of Object.entries(summary)) log(`  delete  ${reason}: ${item.n}`);
    log(`Rows to delete: ${removable}. Rows to keep: ${Number(total) - removable}.`);
    requireExpected(summary, expected);
    log("Counts match the review.");
    const changed = differences(await appReads(live), await appReads(live, { afterDelete: true }));
    if (changed.length > 0) throw new Stop(`Data the app reads would change (${changed.join(", ")}).`);
    log("Everything the app reads would stay the same.");
    if (backup) {
      await requireBackup(backup, summary);
      log("Backup holds the same rows.");
    } else {
      log("No backup is set, so delete would refuse to run.");
    }
  });
}

async function remove({ live, backup, log, expected }) {
  await live.query("SET lock_timeout = '15s'");
  const deleted = await inTransaction(live, "BEGIN", async () => {
    // Blocks new rows until the transaction ends. The app can still read.
    await live.query("LOCK TABLE raw_payloads IN SHARE ROW EXCLUSIVE MODE");
    await requireNoSync(live);
    await live.query(`CREATE TEMP TABLE cleanup_rows ON COMMIT DROP AS ${CANDIDATES}`);
    await live.query("ANALYZE cleanup_rows");
    const summary = await candidateSummary(live, "cleanup_rows");
    requireExpected(summary, expected);
    await requireBackup(backup, summary);
    log("Counts match the review, and the backup holds the same rows.");

    const before = await appReads(live);
    const [{ n: total }] = await rows(live, "SELECT count(*) AS n FROM raw_payloads");
    const planned = Object.values(summary).reduce((sum, item) => sum + item.n, 0);
    log(`Deleting ${planned} rows...`);
    await live.query("DELETE FROM raw_payloads r USING cleanup_rows c WHERE r.id = c.id");

    const [{ n: left }] = await rows(live, "SELECT count(*) AS n FROM raw_payloads");
    if (Number(total) - Number(left) !== planned) throw new Stop("The number of deleted rows is wrong.");
    const changed = differences(before, await appReads(live));
    if (changed.length > 0) throw new Stop(`Data the app reads would change (${changed.join(", ")}).`);
    return planned;
  });
  log(`Deleted ${deleted} rows. Everything the app reads is unchanged. Run compact to get the space back.`);
}

async function requireRoom(db, needed, step) {
  const size = await sizes(db);
  if (size.limitMb <= 0) return;
  const free = size.limitMb * MB - size.used;
  if (free < needed) throw new Stop(`${step} needs about ${mb(needed)} free and there is ${mb(free)}.`);
}

async function compact({ live, log }) {
  await live.query("SET lock_timeout = '15s'");
  await requireNoSync(live);
  const [{ n: unused }] = await rows(live, `SELECT count(*) AS n FROM (${CANDIDATES}) c`);
  if (Number(unused) > 0) throw new Stop("Unused rows are still there. Run delete first.");
  const before = await sizes(live);
  const [kept] = await rows(live, "SELECT count(*) AS n, COALESCE(sum(pg_column_size(r.*)), 0) AS bytes FROM raw_payloads r");
  const indexBytes = Number(kept.n) * 300;

  // Smaller indexes first: each one frees room for the full rewrite.
  for (const index of INDEXES) {
    await requireRoom(live, indexBytes, `Rebuilding ${index}`);
    log(`Rebuilding ${index}...`);
    await live.query(`REINDEX INDEX ${index}`);
  }
  await requireRoom(live, Number(kept.bytes) * 1.2 + indexBytes, "Compacting");
  log("Compacting raw_payloads...");
  await live.query("VACUUM FULL raw_payloads");
  await live.query("ANALYZE raw_payloads");
  const after = await sizes(live);
  log(`raw_payloads: ${mb(before.table)} before, ${mb(after.table)} now. All databases: ${mb(after.used)}.`);
}

async function restore({ live, backup, log }) {
  if (!backup) throw new Stop("CLEANUP_BACKUP_DATABASE_URL is not set.");
  const columns = "id, sync_run_id, organization_id, source, partner, kind, external_id, payload, received_at";
  let last = "00000000-0000-0000-0000-000000000000";
  let added = 0;
  for (;;) {
    const ids = (await rows(backup, "SELECT id FROM raw_payloads WHERE id > $1 ORDER BY id LIMIT 2000", [last])).map((row) => row.id);
    if (ids.length === 0) break;
    last = ids[ids.length - 1];
    const present = new Set((await rows(live, "SELECT id FROM raw_payloads WHERE id = ANY($1::uuid[])", [ids])).map((row) => row.id));
    const missing = ids.filter((id) => !present.has(id));
    if (missing.length === 0) continue;
    const [batch] = await rows(
      backup,
      `SELECT jsonb_agg(to_jsonb(r))::text AS data FROM raw_payloads r WHERE id = ANY($1::uuid[])`,
      [missing],
    );
    const inserted = await rows(
      live,
      `INSERT INTO raw_payloads (${columns})
       SELECT ${columns} FROM jsonb_populate_recordset(NULL::raw_payloads, $1::jsonb)
       ON CONFLICT (id) DO NOTHING RETURNING id`,
      [batch.data],
    );
    added += inserted.length;
  }
  log(`Put back ${added} rows.`);
}

const COMMANDS = { check, delete: remove, compact, restore };

export async function run(command, options) {
  const work = COMMANDS[command];
  if (!work) throw new Stop(`Unknown command. Use one of: ${Object.keys(COMMANDS).join(", ")}.`);
  await work({ log: console.log, expected: EXPECTED, ...options });
}

/** Host only. Never print the URL: it holds the password. */
function endpointOf(url, name) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Stop(`${name} is not a valid database URL.`);
  }
  const endpoint = host.split(".")[0];
  if (endpoint.endsWith("-pooler")) throw new Stop(`${name} must be the direct connection, not the pooled one.`);
  return endpoint;
}

async function main() {
  const [command = "check", ...flags] = process.argv.slice(2);
  if (!COMMANDS[command]) throw new Stop(`Unknown command. Use one of: ${Object.keys(COMMANDS).join(", ")}.`);
  const liveUrl = process.env.CLEANUP_DATABASE_URL;
  const backupUrl = process.env.CLEANUP_BACKUP_DATABASE_URL;
  if (!liveUrl) throw new Stop("CLEANUP_DATABASE_URL is not set.");
  const endpoint = endpointOf(liveUrl, "CLEANUP_DATABASE_URL");
  const backupEndpoint = backupUrl ? endpointOf(backupUrl, "CLEANUP_BACKUP_DATABASE_URL") : null;
  if (backupEndpoint === endpoint) throw new Stop("The backup and the live database are the same.");
  console.log(`${command} on ${endpoint}${backupEndpoint ? `, backup ${backupEndpoint}` : ""}`);
  const confirmed = flags.includes("--confirm") && flags[flags.indexOf("--confirm") + 1] === endpoint;
  if (command !== "check" && !confirmed) {
    throw new Stop(`This changes data. To go ahead, add: --confirm ${endpoint}`);
  }

  const { Client } = await import("@neondatabase/serverless");
  const live = new Client(liveUrl);
  const backup = backupUrl ? new Client(backupUrl) : null;
  try {
    await live.connect();
    if (backup) await backup.connect();
    await run(command, { live, backup });
  } finally {
    await Promise.allSettled([live.end(), backup?.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const message = String(error?.message ?? error).replace(/postgres(ql)?:\/\/\S+/g, "[database url]");
    console.error(error instanceof Stop ? `Stopped: ${message}` : `Failed: ${message}`);
    process.exitCode = 1;
  });
}
