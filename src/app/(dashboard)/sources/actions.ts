"use server";

import { revalidatePath, updateTag } from "next/cache";
import { connection } from "next/server";
import { refreshSessionCache, requireAdmin } from "@/lib/auth/server";
import { shouldRefreshSalesReports } from "@/lib/sources/sales-reports-refresh";
import { importSourceFile, runConfiguredSources, runConnector } from "@/lib/sources/run";
import type { SyncState } from "@/lib/sources/types";

export async function syncSourceAction(_prev: SyncState, formData: FormData): Promise<SyncState> {
  await connection();
  const session = await requireAdmin();
  if ("error" in session) return { ok: false, message: session.error };
  await refreshSessionCache();
  const source = String(formData.get("source") ?? "");
  const result = source === "all" ? await runConfiguredSources() : await runConnector(source);
  revalidatePath("/sources");
  revalidatePath("/");
  revalidatePath("/direct");
  revalidatePath("/sales");
  revalidatePath("/spins");
  revalidatePath("/tracking");
  revalidatePath("/leads");
  revalidatePath("/accounts");
  revalidatePath("/promos");
  revalidatePath("/locator");
  revalidatePath("/map");
  if (shouldRefreshSalesReports(result)) updateTag("sales-reports");
  return result;
}

export async function importFileAction(_prev: SyncState, formData: FormData): Promise<SyncState> {
  await connection();
  const session = await requireAdmin();
  if ("error" in session) return { ok: false, message: session.error };
  const source = String(formData.get("source") ?? "");
  const partner = String(formData.get("partner") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a CSV or TSV file." };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ok: false, message: "That file is larger than 8 MB." };
  }
  const text = await file.text();
  const result = await importSourceFile({
    source,
    partner,
    filename: file.name,
    text,
    reportKind: String(formData.get("reportKind") ?? ""),
    periodWeeks: String(formData.get("periodWeeks") ?? ""),
  });
  revalidatePath("/sources");
  revalidatePath("/");
  revalidatePath("/kehe");
  revalidatePath("/unfi");
  revalidatePath("/direct");
  revalidatePath("/dsd");
  revalidatePath("/spins");
  revalidatePath("/skus");
  revalidatePath("/promos");
  revalidatePath("/locator");
  revalidatePath("/map");
  revalidatePath("/tracking");
  if (shouldRefreshSalesReports(result)) updateTag("sales-reports");
  return result;
}
