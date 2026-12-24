"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import {
  DISTRIBUTOR_RECORD_SETS,
  getDistributorRecords,
  type DistributorRecordSet,
  type DistributorTarget,
} from "@/lib/directory/distributor-records";
import { parseDirectoryScope } from "@/lib/directory/params";
import type { DrawerResult } from "@/lib/metric-records-model";

export type DistributorRecordsRequest = {
  target: DistributorTarget;
  set: DistributorRecordSet;
  /** Region and period params from the page URL. */
  query: { region?: string; range?: string; from?: string; to?: string; year?: string };
};

export async function loadDistributorRecordsAction(request: DistributorRecordsRequest): Promise<DrawerResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!DISTRIBUTOR_RECORD_SETS.includes(request.set)) return { ok: false, message: "That list is not available." };
  const { region, range, from, to, year } = request.query;
  const { scope } = parseDirectoryScope({ region, range, from, to, year }, new Date());
  const target: DistributorTarget = {
    level: "distributor",
    ids: request.target.ids.map(String),
    keys: request.target.keys.map(String),
  };
  const result = await getDistributorRecords(target, scope, request.set);
  if (result.state === "ready") {
    return { ok: true, kind: request.set.startsWith("served-") ? "location" : "order", rows: result.data };
  }
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  return { ok: false, message: result.state === "error" ? result.message : "This distributor was not found." };
}
