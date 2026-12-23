import { AsyncLocalStorage } from "node:async_hooks";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { cache } from "react";
import { ensureSchema, getSql, type Sql } from "@/lib/db";
import type { GenerationState } from "@/lib/data-generation-model";

/**
 * Versions of the shared ("use cache: remote") results. Every shared result takes the version as its first argument,
 * so results for different versions never replace each other.
 *
 * Pages read the published version. A sync starts a new version (`building`); the refresh after it loads the most-used
 * views for that version while pages keep showing the published one, then publishes it. Nobody waits for a cold page
 * after a sync, and every page switches to the new data at the same moment.
 */
export const DATA_GENERATION_TAG = "data-generation";

export { MAX_BUILD_MS, type GenerationState } from "@/lib/data-generation-model";

const override = new AsyncLocalStorage<number>();

/**
 * The version shared results are read and saved under: the published one, or the one a refresh is loading.
 *
 * A cached function's body does not see the caller's version (Next runs it in a clean context), so one shared result
 * that reads another must pass its own `generation` down: call the inner `xFor(generation, ...)` or wrap the work in
 * `withGeneration(generation, ...)`. Reading the version there instead would mix versions and tie the result to the
 * version state, so that is an error outside production and logged in production.
 */
export async function dataGeneration(): Promise<number> {
  const chosen = override.getStore();
  if (chosen !== undefined) return chosen;
  if (insideSharedResult()) {
    const message = "dataGeneration() was called inside a cached function. Pass the version down instead.";
    if (process.env.NODE_ENV !== "production") throw new Error(message);
    console.error(message, new Error().stack);
  }
  return publishedForRequest();
}

/** One read of the shared version state per page request, however many sections ask. */
const publishedForRequest = cache(async () => (await generationState()).published);

function insideSharedResult() {
  try {
    const type = workUnitAsyncStorage.getStore()?.type;
    return type === "cache" || type === "private-cache";
  } catch {
    return false;
  }
}

/** Runs `load` against version `generation`, for the refresh that loads a version before it is published. */
export function withGeneration<T>(generation: number, load: () => Promise<T>): Promise<T> {
  return override.run(generation, load);
}

/**
 * Published and building versions, shared. Starting or publishing a version clears it, but Next applies that only when
 * the job that did it finishes (or never, if the job is cut off), so it is also re-read in the background every
 * 30 seconds: pages switch to a published version within about 30 seconds either way, and never wait for the read.
 */
export async function generationState(): Promise<GenerationState> {
  "use cache: remote";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 * 60 * 24 * 30 });
  cacheTag(DATA_GENERATION_TAG);
  return readGenerationState();
}

/** Straight from the database, for the refresh. */
export async function readGenerationState(): Promise<GenerationState> {
  const sql = getSql();
  if (!sql) return { published: 0, publishedAt: null, building: null, buildingSince: null };
  await ensureSchema();
  const rows = await sql`
    SELECT published, published_at, building, building_since FROM data_generation WHERE id = 1
  `;
  return toState(rows[0]);
}

/**
 * A sync saved new data: start a new version. Pages keep the published one until the refresh publishes this one.
 * Starting again while a refresh runs is fine: the newer version replaces it, since it holds data the older one lacks.
 */
export async function startGeneration(sql: Sql) {
  await ensureSchema();
  const rows = await sql`
    UPDATE data_generation
    SET building = GREATEST(published, COALESCE(building, 0)) + 1,
        -- Kept from the first unpublished sync, so syncs in a row cannot keep postponing the MAX_BUILD_MS fallback.
        building_since = COALESCE(building_since, now())
    WHERE id = 1
    RETURNING published, published_at, building, building_since
  `;
  forgetGenerationState();
  return toState(rows[0]);
}

/** Pages switch to `generation`. Does nothing when a newer sync has started a later version since. */
export async function publishGeneration(sql: Sql, generation: number) {
  const rows = await sql`
    UPDATE data_generation
    SET published = ${generation}, published_at = now(), building = NULL, building_since = NULL
    WHERE id = 1 AND building = ${generation}
    RETURNING published
  `;
  forgetGenerationState();
  return rows.length > 0;
}

/** A new version that pages use at once, for the Sync button and file imports: the person who clicked sees new data. */
export async function publishNewGeneration(sql: Sql) {
  await ensureSchema();
  await sql`
    UPDATE data_generation
    SET published = GREATEST(published, COALESCE(building, 0)) + 1, published_at = now(), building = NULL,
        building_since = NULL
    WHERE id = 1
  `;
  forgetGenerationState();
}

function forgetGenerationState() {
  revalidateTag(DATA_GENERATION_TAG, { expire: 0 });
}

function toState(row: Record<string, unknown> | undefined): GenerationState {
  return {
    published: Number(row?.published ?? 0),
    publishedAt: iso(row?.published_at),
    building: row?.building == null ? null : Number(row.building),
    buildingSince: iso(row?.building_since),
  };
}

function iso(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" && value ? new Date(value).toISOString() : null;
}
