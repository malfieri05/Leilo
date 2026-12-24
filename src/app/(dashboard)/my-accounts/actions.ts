"use server";

import { refresh } from "next/cache";
import { hiddenDb } from "@/lib/reps/hidden-load";
import { hideRecord, restoreRecord, type HideResult, type Run } from "@/lib/reps/hidden-store";

/** The email always comes from the session, so nobody can hide or restore anything on another person's My Accounts. */
async function act(work: (run: Run, email: string) => Promise<HideResult>): Promise<HideResult> {
  try {
    const ready = await hiddenDb();
    if (!ready) return { ok: false, message: "Sign in again to change your list." };
    const result = await work(ready.run, ready.email);
    // Hides are read live, so the page only needs drawing again. revalidatePath would also drop the shared cached numbers.
    if (result.ok) refresh();
    return result;
  } catch {
    return { ok: false, message: "Your list could not be saved. Try again." };
  }
}

export async function hideFromMyListAction(input: { kind: string; id: string; reason: string }) {
  return act((run, email) => hideRecord(run, email, input));
}

export async function restoreToMyListAction(input: { kind: string; id: string }) {
  return act((run, email) => restoreRecord(run, email, input));
}
