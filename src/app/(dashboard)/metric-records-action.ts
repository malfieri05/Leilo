"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { isMetricKey, type MetricRecordsRequest, type MetricRecordsResult } from "@/lib/metric-records-model";
import { loadMetricRecords } from "@/lib/sources/metric-records";

export async function loadMetricRecordsAction(request: MetricRecordsRequest): Promise<MetricRecordsResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!isMetricKey(request.metric)) return { ok: false, message: "That list is not available." };
  return loadMetricRecords(request);
}
