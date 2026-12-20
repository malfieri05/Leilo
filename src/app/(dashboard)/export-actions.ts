"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { loadPageExport } from "@/lib/export/page-export";
import type { ExportPayload } from "@/lib/export/types";

export async function exportCurrentViewAction(pathname: string, search: string): Promise<ExportPayload> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, message: session.error };
  if (!pathname.startsWith("/") || pathname.startsWith("//")) {
    return { ok: false, message: "This view could not be exported." };
  }
  return loadPageExport(pathname, search);
}
