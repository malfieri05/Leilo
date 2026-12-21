"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { queryChartLocations, type ChartPick, type ChartScope } from "@/lib/charts/load";
import { FLOW_STEPS } from "@/lib/charts/model";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import type { DrawerResult } from "@/lib/metric-records-model";
import { channelKeys } from "@/lib/sources/sales-overview-model";

const REGIONS = ["nationwide", "california", "southeast"];
const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Locations behind a bar of the new vs lost chart, or a state on the heat map. */
export async function loadChartLocationsAction(scope: ChartScope, pick: ChartPick): Promise<DrawerResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  const known =
    REGIONS.includes(scope.region) &&
    channelKeys.includes(scope.channel) &&
    (scope.partner == null || typeof scope.partner === "string") &&
    (scope.from == null || day(scope.from)) &&
    day(scope.to) &&
    (pick.chart === "state"
      ? /^([A-Z]{2})?$/.test(pick.state)
      : pick.chart === "flow" && FLOW_STEPS.includes(pick.step) && day(pick.from) && day(pick.to));
  if (!known) return { ok: false, message: "Unknown list." };
  const sql = hasDatabase() ? getSql() : null;
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    return { ok: true, kind: "location", rows: await queryChartLocations(sql, await leiloOrganizationId(sql), scope, pick) };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Could not load these locations." };
  }
}
