import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { cache } from "react";
import { schemaStatements } from "@/lib/db/schema";

export type Sql = NeonQueryFunction<false, false>;

/** Bump when schemaStatements change so production reapplies DDL once. */
const SCHEMA_STAMP = "2026-12-27-speed-2";

let schemaReady: Promise<void> | null = null;
let pooledSql: Sql | null = null;
let pooledUrl: string | null = null;
let migrationClient: Sql | null = null;
let migrationUrl: string | null = null;

/**
 * At most this many queries at once from one server. A cold Sales page starts about 40 together, and the database has
 * one processor, so beyond this they only wait in its queue (and spill sorts to disk) instead of in ours. Measured on
 * the 1 CU test branch, Dec 26: a cold Sales overview took 4.5 s uncapped and 4.6 s at 16; caps of 8 and 4 made it 20%
 * slower. The cap matters when several cold pages, or a page and the refresh job, load at the same time.
 */
const MAX_QUERIES_AT_ONCE = 16;
let running = 0;
const waiting: (() => void)[] = [];

function acquire(): Promise<void> {
  if (running < MAX_QUERIES_AT_ONCE) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function release() {
  const next = waiting.shift();
  if (next) next();
  else running -= 1;
}

/** A query that has not answered after this long gives up its slot (it keeps running), so a hung request cannot block. */
const SLOT_HOLD_MS = 60_000;

function limited<T>(run: () => Promise<T>): Promise<T> {
  return acquire().then(() => {
    let held = true;
    const free = () => {
      if (!held) return;
      held = false;
      clearTimeout(timer);
      release();
    };
    const timer = setTimeout(free, SLOT_HOLD_MS);
    timer.unref?.();
    return run().finally(free);
  });
}

type Executable = { execute: (...args: unknown[]) => Promise<unknown> };

/**
 * Identical reads already running on this server, by text and values. A cold Sales page asks for some of the same
 * totals from several bands at once (order-method totals three times); later callers share the first one's answer.
 * Only while it runs: nothing is kept afterwards, and any write empties the list, so a read sent after a write never
 * gets an answer from before it.
 */
const WRITE_WORDS = /\b(insert|update|delete|merge|truncate|alter|create|drop|grant|lock|nextval|setval|pg_advisory\w*|set_config)\b|\bfor\s+(update|share|no\s+key|key)\b/i;

function isRead(text: string) {
  return /^\s*(select|with)\b/i.test(text) && !WRITE_WORDS.test(text);
}

/** The key for a read; null when the values cannot be written out (that read then runs on its own). */
function readKey(text: string, params: unknown, options: unknown) {
  // Reads with driver options (full results, array rows) run on their own: their results are not plain rows.
  if (options != null && options !== "tag") return null;
  try {
    return JSON.stringify([text, params ?? []]);
  } catch {
    return null;
  }
}

/**
 * Each caller gets its own copy, so one caller changing its rows cannot change another's. Rows hold plain values, dates,
 * arrays and JSON objects. Dates are rebuilt with the current `Date` (not `structuredClone`), so `instanceof Date`
 * checks keep working when a test replaces `Date` to pin today.
 */
function copyOf<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyOf) as T;
  if (Object.prototype.toString.call(value) === "[object Date]") return new Date((value as Date).getTime()) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) copy[key] = copyOf(item);
    return copy as T;
  }
  return value;
}

type SharedRead = { started: Promise<unknown>; joined: number; pristine?: unknown };
const readsInFlight = new Map<string, SharedRead>();

/** Writes and transactions running now. While any runs, reads are neither shared nor offered for sharing. */
let writesRunning = 0;

function shared(key: string, run: () => Promise<unknown>) {
  const running = readsInFlight.get(key);
  if (running) {
    running.joined += 1;
    return running.started.then(() => copyOf(running.pristine));
  }
  const started = run();
  const entry: SharedRead = { started, joined: 0 };
  // Registered before the first caller's own code, so callers that joined copy the rows before it can change them.
  // Nothing is copied when no one joined.
  started.then((rows) => {
    if (entry.joined) entry.pristine = copyOf(rows);
  }, () => undefined);
  readsInFlight.set(key, entry);
  const forget = () => {
    if (readsInFlight.get(key) === entry) readsInFlight.delete(key);
  };
  started.then(forget, forget);
  return started;
}

/** A write empties the list when it starts and again when it ends, so no read joins one sent before it finished. */
function writing<T>(run: () => Promise<T>): Promise<T> {
  writesRunning += 1;
  readsInFlight.clear();
  let running = true;
  const done = () => {
    if (!running) return;
    running = false;
    clearTimeout(timer);
    writesRunning -= 1;
    readsInFlight.clear();
  };
  // A write that never answers stops pausing shared reads when its slot is given up.
  const timer = setTimeout(done, SLOT_HOLD_MS);
  timer.unref?.();
  return run().finally(done);
}

/**
 * The driver's query objects run when awaited, through their `execute` property; a transaction reads only their text
 * and values. Wrapping `execute` puts every query, and each transaction (one request), through the cap.
 */
export function capped(sql: Sql): Sql {
  const wrap = <Q>(query: Q, text: string, key: () => string | null): Q => {
    const item = query as unknown as Executable;
    const execute = item.execute;
    item.execute = (...args: unknown[]) => {
      const run = () => limited(() => execute.apply(item, args));
      if (!isRead(text)) return writing(run);
      const readAs = writesRunning ? null : key();
      return readAs ? shared(readAs, run) : run();
    };
    return query;
  };
  const tag = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("$?");
    return wrap(sql(strings, ...values), text, () => readKey(text, values, "tag"));
  }) as Sql;
  Object.assign(tag, sql);
  tag.query = ((text: string, params?: unknown[], options?: unknown) =>
    wrap(sql.query(text, params, options as Parameters<Sql["query"]>[2]), text, () => readKey(text, params, options))) as Sql["query"];
  tag.transaction = ((...args: Parameters<Sql["transaction"]>) =>
    writing(() => limited(() => sql.transaction(...args)))) as Sql["transaction"];
  return tag;
}

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (pooledSql && pooledUrl === url) return pooledSql;
  pooledSql = capped(neon(url));
  pooledUrl = url;
  return pooledSql;
}

function migrationSql() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) return null;
  if (migrationClient && migrationUrl === url) return migrationClient;
  migrationClient = capped(neon(url));
  migrationUrl = url;
  return migrationClient;
}

export function publicError(error: unknown) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  if (/postgres(ql)?:\/\//i.test(message) || /password authentication/i.test(message)) {
    return "The database connection failed.";
  }
  return message.slice(0, 400);
}

export async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = applySchema().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

async function applySchema() {
  const sql = migrationSql();
  if (!sql) return;
  if (process.env.NODE_ENV === "production") {
    try {
      const stamped = await sql`SELECT id FROM schema_stamps WHERE id = ${SCHEMA_STAMP} LIMIT 1`;
      if (stamped.length > 0) return;
    } catch {
      /* table missing on first boot — apply statements */
    }
  }
  for (const statement of schemaStatements) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await sql.query(statement);
        break;
      } catch (error) {
        const text = error instanceof Error ? error.message : "";
        const extension = statement.includes("CREATE EXTENSION");
        if (extension && /already exists|permission denied/i.test(text)) break;
        // Another server added the same constraint between this one's DROP and ADD.
        if (/ADD CONSTRAINT/i.test(statement) && /already exists/i.test(text)) break;
        // Two servers (or build workers) applying the same new schema at once: wait and run it again.
        if (attempt < 4 && /concurrently|deadlock detected|duplicate key value/i.test(text)) {
          await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
          continue;
        }
        throw error;
      }
    }
  }
  if (process.env.NODE_ENV === "production") {
    await sql`
      INSERT INTO schema_stamps (id)
      VALUES (${SCHEMA_STAMP})
      ON CONFLICT (id) DO UPDATE SET applied_at = now()
    `;
  }
}

/** The id never changes, so each server reads it once instead of once per request. A failed read is tried again. */
let organizationIdOnce: Promise<string> | null = null;

export const leiloOrganizationId = cache(async function leiloOrganizationId(sql: Sql) {
  organizationIdOnce ??= readOrganizationId(sql).catch((error: unknown) => {
    organizationIdOnce = null;
    throw error;
  });
  return organizationIdOnce;
});

async function readOrganizationId(sql: Sql) {
  await ensureSchema();
  const rows = await sql`SELECT id FROM organizations WHERE name = 'Leilo' LIMIT 1`;
  const id = rows[0]?.id;
  if (typeof id !== "string") {
    throw new Error("The Leilo organization row is missing.");
  }
  return id;
}
