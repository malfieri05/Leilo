"use server";

import { connection } from "next/server";
import { requireSessionUser } from "@/lib/auth/server";
import { runGlobalSearch } from "@/lib/search/global-search-load";
import type { SearchResult } from "@/lib/search/model";

export async function globalSearchAction(query: string): Promise<SearchResult> {
  await connection();
  const session = await requireSessionUser();
  if ("error" in session) return { ok: false, query, message: session.error };
  if (typeof query !== "string") return { ok: false, query: "", message: "Type something to search." };
  return runGlobalSearch(query);
}
