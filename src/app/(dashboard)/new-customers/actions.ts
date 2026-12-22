"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { loadNewCustomerOrders, type NcOrdersResult } from "@/lib/new-customers/orders";
import { todayIso } from "@/lib/sources/sales-overview-model";

/** Orders for the New Customers row drawer. Read-only. */
export async function loadNewCustomerOrdersAction(locationId: string, from: string): Promise<NcOrdersResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  return loadNewCustomerOrders(String(locationId), String(from), todayIso());
}
