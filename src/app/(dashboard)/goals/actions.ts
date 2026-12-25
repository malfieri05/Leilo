"use server";

import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import { ensureSchema, getSql } from "@/lib/db";
import { isGoalView } from "@/lib/goals/model";
import { saveGoalPrefs } from "@/lib/goals/store";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Remembers the signed-in person's own view and closed sections. */
export async function saveGoalPrefsAction(view: string, closed: string[]): Promise<void> {
  const user = await getSessionUser();
  const sql = getSql();
  if (!user || !sql || !isGoalView(view) || !Array.isArray(closed)) return;
  try {
    await ensureSchema();
    await saveGoalPrefs(sql, normalizedEmail(user.email), { view, closed: closed.filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 300) });
  } catch (error) {
    console.error("Goals: view not saved", error);
  }
}
