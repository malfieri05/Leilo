"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import {
  loadChannelAccountList,
  type ChannelAccountRow,
} from "@/lib/sources/channel-account-list";
import { loadChannelSkuList, type ChannelSkuRow } from "@/lib/sources/channel-sku-list";
import {
  loadDirectActivityList,
  type DirectActivityDays,
  type DirectActivityKind,
  type DirectActivityRow,
} from "@/lib/sources/direct-activity-list";
import {
  throughRetailersForChannel,
  type DistributorChannel,
  type ThroughRetailerRow,
} from "@/lib/sources/sales-to-through";
import {
  loadOverviewDetailRows,
  loadOverviewTierRows,
  type AccountDetailRetailer,
  type OverviewGrain,
} from "@/lib/sources/sales-overview";
import type { RegionKey, TierAccount } from "@/lib/sources/sales-overview-model";

const CHANNELS = new Set<DistributorChannel>(["KEHE", "DSD", "UNFI"]);
const REGIONS = new Set<RegionKey>(["nationwide", "california", "southeast"]);
const ACTIVITY_KINDS = new Set<DirectActivityKind>(["locations", "accounts"]);
const ACTIVITY_DAYS = new Set<DirectActivityDays>([30, 60, 90]);

const GRAINS = new Set<OverviewGrain>(["location", "account"]);

export type OverviewDetailInput = {
  region: RegionKey;
  from: string | null;
  to: string | null;
  grain: OverviewGrain;
};

/** Rows for the Sales overview Account details lists, loaded when a list is opened. */
export async function loadOverviewDetailAction(
  input: OverviewDetailInput,
): Promise<{ ok: true; data: AccountDetailRetailer[] } | { ok: false; message: string }> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!GRAINS.has(input.grain)) return { ok: false, message: "Unknown list." };
  if (!dateOrEmpty(input.from) || !dateOrEmpty(input.to)) return { ok: false, message: "Unknown period." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  try {
    return { ok: true, data: await loadOverviewDetailRows(input.region, { from: input.from, to: input.to }, input.grain) };
  } catch (error) {
    console.error(error);
    return { ok: false, message: input.grain === "location" ? "Could not load locations." : "Could not load accounts." };
  }
}

export type OverviewTierInput = { region: RegionKey; from: string | null; to: string | null; today: string };

/** Rows for the Sales overview Tiered Direct bands, loaded when a band is opened or an industry is picked. */
export async function loadOverviewTiersAction(
  input: OverviewTierInput,
): Promise<{ ok: true; data: { accounts: TierAccount[]; locations: TierAccount[] } } | { ok: false; message: string }> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!dateOrEmpty(input.from) || !dateOrEmpty(input.to)) return { ok: false, message: "Unknown period." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.today)) return { ok: false, message: "Unknown period." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  try {
    return { ok: true, data: await loadOverviewTierRows(input.region, { from: input.from, to: input.to }, input.today) };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Could not load the bands." };
  }
}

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

export type DirectActivityResult =
  | { ok: true; rows: DirectActivityRow[] }
  | { ok: false; message: string };

export async function loadDirectActivityAction(input: {
  region: RegionKey;
  today: string;
  kind: DirectActivityKind;
  days: DirectActivityDays;
}): Promise<DirectActivityResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!ACTIVITY_KINDS.has(input.kind)) return { ok: false, message: "Unknown list." };
  if (!ACTIVITY_DAYS.has(input.days)) return { ok: false, message: "Unknown window." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.today)) return { ok: false, message: "Unknown window." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const rows = await loadDirectActivityList(sql, organizationId, input.region, input.today, input.kind, input.days);
    return { ok: true, rows };
  } catch (error) {
    console.error(error);
    return { ok: false, message: input.kind === "locations" ? "Could not load locations." : "Could not load accounts." };
  }
}

export type ChannelAccountsResult =
  | { ok: true; rows: ChannelAccountRow[] }
  | { ok: false; message: string };

export async function loadChannelAccountsAction(input: {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  partner?: string | null;
}): Promise<ChannelAccountsResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!CHANNELS.has(input.channel)) return { ok: false, message: "Unknown channel." };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!dateOrEmpty(input.from) || !dateOrEmpty(input.to)) return { ok: false, message: "Unknown period." };
  if (input.partner != null && typeof input.partner !== "string") return { ok: false, message: "Unknown partner." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const rows = await loadChannelAccountList(
      sql,
      organizationId,
      input.channel,
      input.region,
      input.from,
      input.to,
      input.channel === "DSD" ? input.partner ?? null : null,
    );
    return { ok: true, rows };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Could not load accounts." };
  }
}

function dateOrEmpty(value: string | null) {
  return value == null || /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export type ChannelSkusResult = { ok: true; rows: ChannelSkuRow[] } | { ok: false; message: string };

export async function loadChannelSkusAction(input: {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  partner?: string | null;
}): Promise<ChannelSkusResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!CHANNELS.has(input.channel)) return { ok: false, message: "Unknown channel." };
  if (!REGIONS.has(input.region)) return { ok: false, message: "Unknown region." };
  if (!dateOrEmpty(input.from) || !dateOrEmpty(input.to)) return { ok: false, message: "Unknown period." };
  if (input.partner != null && typeof input.partner !== "string") return { ok: false, message: "Unknown partner." };
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const rows = await loadChannelSkuList(
      sql,
      organizationId,
      input.channel,
      input.region,
      input.from,
      input.to,
      input.channel === "DSD" ? input.partner ?? null : null,
    );
    return { ok: true, rows };
  } catch (error) {
    console.error(error);
    return { ok: false, message: "Could not load SKUs." };
  }
}