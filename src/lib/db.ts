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

function limited<T>(run: () => Promise<T>): Promise<T> {
  return acquire().then(() => run().finally(release));
}

type Executable = { execute: (...args: unknown[]) => Promise<unknown> };

/**
 * The driver's query objects run when awaited, through their `execute` property; a transaction reads only their text
 * and values. Wrapping `execute` puts every query, and each transaction (one request), through the cap.
 */
function capped(sql: Sql): Sql {
  const wrap = <Q>(query: Q): Q => {
    const item = query as unknown as Executable;
    const execute = item.execute;
    item.execute = (...args: unknown[]) => limited(() => execute.apply(item, args));
    return query;
  };
  const tag = ((strings: TemplateStringsArray, ...values: unknown[]) => wrap(sql(strings, ...values))) as Sql;
  Object.assign(tag, sql);
  tag.query = ((...args: Parameters<Sql["query"]>) => wrap(sql.query(...args))) as Sql["query"];
  tag.transaction = ((...args: Parameters<Sql["transaction"]>) => limited(() => sql.transaction(...args))) as Sql["transaction"];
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
