"use server";

import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { publishStoreLocatorToSheet } from "@/lib/sources/locator/publish-sheet";
import type { SyncState } from "@/lib/sources/types";

export async function publishStoreLocatorAction(_prev: SyncState): Promise<SyncState> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  const result = await publishStoreLocatorToSheet();
  if (result.ok) {
    revalidatePath("/locator");
    revalidatePath("/retailer-map");
  }
  return result;
}