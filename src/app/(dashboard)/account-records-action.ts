"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import {
  ACCOUNT_ORDER_SETS,
  getAccountOrders,
  type AccountOrderSet,
  type OrdersTarget,
} from "@/lib/directory/account-records";
import { parseDirectoryScope } from "@/lib/directory/params";
import type { DrawerResult } from "@/lib/metric-records-model";

export type AccountRecordsRequest = {
  target: OrdersTarget;
  set: AccountOrderSet;
  /** Region and period params from the page URL. */
  query: { region?: string; range?: string; from?: string; to?: string; year?: string };
};

export async function loadAccountRecordsAction(request: AccountRecordsRequest): Promise<DrawerResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!ACCOUNT_ORDER_SETS.includes(request.set)) return { ok: false, message: "That list is not available." };
  const { region, range, from, to, year } = request.query;
  const { scope } = parseDirectoryScope({ region, range, from, to, year }, new Date());
  const level = request.target.level === "location" ? "location" : "account";
  const result = await getAccountOrders({ level, id: String(request.target.id) }, scope, request.set);
  if (result.state === "ready") return { ok: true, kind: "order", rows: result.data };
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  return { ok: false, message: result.state === "error" ? result.message : `This ${level} was not found.` };
}
