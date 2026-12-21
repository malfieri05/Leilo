import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import type { Loaded } from "@/lib/directory/types";

/** Opens the database once and turns failures into the typed states the pages render. */
export async function withDirectoryDb<T>(
  run: (sql: Sql, organizationId: string) => Promise<Loaded<T>>,
): Promise<Loaded<T>> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    return await run(sql, organizationId);
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

export function str(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

export function blank(value: unknown) {
  const text = str(value).trim();
  return text || null;
}

export function dateOnly(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = str(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** A Postgres text[] (or null) as a string array without blanks. */
export function textArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? "").trim()).filter(Boolean) : [];
}
