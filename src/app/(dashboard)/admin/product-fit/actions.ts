"use server";

import { revalidatePath } from "next/cache";
import { FIT_RULES, FIT_RULE_LABELS, type FitRule } from "@/config/product-fit";
import { requireAdmin } from "@/lib/auth/admin";
import { ensureSchema, getSql, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { loadPodGaps } from "@/lib/pod-gaps/load";
import { POD_KIND_LABELS, POD_KINDS, type PodKind } from "@/lib/pods/events";
import { forgetAppliedFit } from "@/lib/product-fit/load";
import {
  applyFitRules,
  resetFitRules,
  setFitRule,
  setFitSetting,
  validFitSetting,
  type FitSettingKey,
} from "@/lib/product-fit/store";
import { todayIso } from "@/lib/sources/sales-overview-model";

export type FitActionResult = { ok: boolean; message: string };

const PAGE = "/admin/product-fit";

/** Admin check, then the write. A Server Action can be called by anyone signed in, so each one starts here. */
async function asAdmin(write: (sql: Sql, organizationId: string, actor: string) => Promise<FitActionResult>): Promise<FitActionResult> {
  const actor = await requireAdmin();
  if ("error" in actor) return { ok: false, message: actor.error };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    return await write(sql, await leiloOrganizationId(sql), actor.email);
  } catch (error) {
    return { ok: false, message: publicError(error) };
  } finally {
    revalidatePath(PAGE);
  }
}

export async function setFitRuleAction(industry: string, kind: string, rule: string): Promise<FitActionResult> {
  const name = String(industry).trim();
  if (name.length > 200 || !POD_KINDS.includes(kind as PodKind) || !FIT_RULES.includes(rule as FitRule)) {
    return { ok: false, message: "That rule is not one of Always, Auto or Never." };
  }
  return asAdmin(async (sql, organizationId, actor) => {
    const from = await setFitRule(sql, organizationId, actor, name, kind as PodKind, rule as FitRule);
    const what = `${name || "No Industry Type"} × ${POD_KIND_LABELS[kind as PodKind]}`;
    return { ok: true, message: from ? `${what}: ${FIT_RULE_LABELS[from]} → ${FIT_RULE_LABELS[rule as FitRule]}.` : `${what} was already ${FIT_RULE_LABELS[rule as FitRule]}.` };
  });
}

/** `value` is what the admin typed: a percent for the threshold, a count for the minimum. */
export async function setFitSettingAction(key: string, value: number): Promise<FitActionResult> {
  if (key !== "minAdoption" && key !== "minActive") return { ok: false, message: "Unknown setting." };
  const stored = key === "minAdoption" ? Math.round(Number(value) * 100) / 10_000 : Number(value);
  if (!validFitSetting(key as FitSettingKey, stored)) {
    return { ok: false, message: key === "minAdoption" ? "Enter a percent from 0 to 100." : "Enter a whole number of 1 or more." };
  }
  return asAdmin(async (sql, organizationId, actor) => {
    await setFitSetting(sql, organizationId, actor, key as FitSettingKey, stored);
    return { ok: true, message: "Saved." };
  });
}

export async function resetFitRulesAction(): Promise<FitActionResult> {
  return asAdmin(async (sql, organizationId, actor) => {
    await resetFitRules(sql, organizationId, actor);
    return { ok: true, message: "Back to the starting rules. POD Gaps uses them after the next sync, or now with Recalculate now." };
  });
}

/** POD Gaps starts using the rules now, and its fit table is built at once so the next visitor does not wait. */
export async function recalculateFitAction(): Promise<FitActionResult> {
  return asAdmin(async (sql, organizationId, actor) => {
    const applied = await applyFitRules(sql, organizationId, actor, true);
    forgetAppliedFit();
    if (applied) await loadPodGaps(todayIso(), applied);
    return { ok: true, message: "POD Gaps now uses these rules. Pages show them within 30 seconds." };
  });
}
