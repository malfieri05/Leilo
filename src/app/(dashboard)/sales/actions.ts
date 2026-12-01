"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import {
  throughRetailersForChannel,
  type DistributorChannel,
  type ThroughRetailerRow,
} from "@/lib/sources/sales-to-through";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

const CHANNELS = new Set<DistributorChannel>(["KEHE", "DSD", "UNFI"]);
const REGIONS = new Set<RegionKey>(["nationwide", "california", "southeast"]);

export type ThroughRetailersResult =
  | { ok: true; retailers: ThroughRetailerRow[] }
  | { ok: false; message: string };

export async function loadThroughRetailersAction(input: {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  partner?: string | null;
}): Promise<ThroughRetailersResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!CHANNELS.has(input.channel)) return { ok: false, message: "Unknown channel." };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const retailers = await throughRetailersForChannel(
      sql,
      organizationId,
      input.channel,
      input.region,
      { from: input.from, to: input.to },
      input.partner ?? null,
    );
    return { ok: true, retailers };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Could not load retailers." };
  }
}