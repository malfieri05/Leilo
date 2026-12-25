"use server";

import { LICENSE_STATES } from "@/config/lead-finder";
import { requireAdmin } from "@/lib/auth/admin";
import { requireSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, publicError } from "@/lib/db";
import { LEAD_STATES, readFilters } from "@/lib/lead-finder/filters";
import { refreshLicenses } from "@/lib/lead-finder/licenses";
import type { LeadReport } from "@/lib/lead-finder/report";
import { deleteLeadReport, openLeadReport, runLeadReport, saveLeadReport, type SavedReport } from "@/lib/lead-finder/run";
import { todayIso } from "@/lib/sources/sales-overview-model";

type OpenReport = { saved: SavedReport; report: LeadReport };

/** Runs a report and saves it. Any signed-in person may; only the Run report button calls it. */
export async function runLeadReportAction(input: unknown): Promise<OpenReport | { error: string }> {
  const session = await requireSessionUser();
  if ("error" in session) return { error: session.error };
  const filters = readFilters(input);
  if ("error" in filters) return filters;
  try {
    const report = await runLeadReport(filters);
    return { saved: await saveLeadReport(report, session.user.email), report };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function openLeadReportAction(id: string): Promise<OpenReport | { error: string }> {
  const session = await requireSessionUser();
  if ("error" in session) return { error: session.error };
  try {
    return (await openLeadReport(String(id))) ?? { error: "That report is no longer saved." };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function deleteLeadReportAction(id: string): Promise<{ ok: true } | { error: string }> {
  const session = await requireSessionUser();
  if ("error" in session) return { error: session.error };
  try {
    const admin = !("error" in (await requireAdmin()));
    return (await deleteLeadReport(String(id), session.user.email, admin)) ? { ok: true } : { error: "Only the person who ran a report or an admin can delete it." };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function leadCountiesAction(state: string): Promise<{ fips: string; name: string }[]> {
  const session = await requireSessionUser();
  const sql = getSql();
  if ("error" in session || !sql || !LEAD_STATES.some((item) => item.code === state)) return [];
  try {
    await ensureSchema();
    return (await sql`SELECT fips, name FROM lead_counties WHERE state = ${state} ORDER BY name`).map((row) => ({ fips: String(row.fips), name: String(row.name) }));
  } catch {
    return [];
  }
}

/** Downloads one state's official license file. Admins only, and only when they click. */
export async function refreshLeadLicensesAction(state: string): Promise<{ count: number; date: string } | { error: string }> {
  const admin = await requireAdmin();
  if ("error" in admin) return { error: admin.error };
  const known = LICENSE_STATES.find((item) => item === state);
  const sql = getSql();
  if (!known || !sql) return { error: "Choose a state with a license file." };
  try {
    await ensureSchema();
    const date = todayIso();
    return { count: await refreshLicenses(sql, known, admin.email, date), date };
  } catch (error) {
    return { error: publicError(error) };
  }
}
