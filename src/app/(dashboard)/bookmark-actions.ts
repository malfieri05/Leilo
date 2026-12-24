"use server";

import { isAdminEmail } from "@/lib/auth/admin";
import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";
import type { BookmarkList } from "@/lib/bookmarks/model";
import {
  addBookmark,
  deleteBookmark,
  readBookmarks,
  renameBookmark,
  reorderBookmarks,
  type Actor,
  type Result,
  type Run,
} from "@/lib/bookmarks/store";
import { ensureSchema, getSql } from "@/lib/db";

/**
 * Bookmarks for the signed-in person. The email always comes from the session cookie and admin from the invite
 * list, read live, so nobody can read or change another person's bookmarks by sending a different email or id.
 */
async function context(): Promise<{ run: Run; actor: Actor } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to use bookmarks." };
  const sql = getSql();
  if (!sql) return { error: "The database is not connected." };
  await ensureSchema();
  const email = normalizedEmail(user.email);
  const run: Run = (text, params) => sql.query(text, params ?? []) as Promise<Record<string, unknown>[]>;
  return { run, actor: { email, admin: await isAdminEmail(email) } };
}

async function act(work: (run: Run, actor: Actor) => Promise<Result>): Promise<Result> {
  const ready = await context();
  if ("error" in ready) return { ok: false, message: ready.error };
  try {
    return await work(ready.run, ready.actor);
  } catch {
    return { ok: false, message: "Bookmarks could not be saved. Try again." };
  }
}

export async function listBookmarksAction(): Promise<{ ok: true; list: BookmarkList; admin: boolean } | { ok: false; message: string }> {
  const ready = await context();
  if ("error" in ready) return { ok: false, message: ready.error };
  try {
    return { ok: true, list: await readBookmarks(ready.run, ready.actor.email), admin: ready.actor.admin };
  } catch {
    return { ok: false, message: "Bookmarks could not be loaded." };
  }
}

export async function addBookmarkAction(input: { name: string; href: string; team: boolean; views: Record<string, unknown> }) {
  return act((run, actor) => addBookmark(run, actor, input));
}

export async function renameBookmarkAction(input: { id: string; name: string; team: boolean }) {
  return act((run, actor) => renameBookmark(run, actor, input));
}

export async function deleteBookmarkAction(input: { id: string; team: boolean }) {
  return act((run, actor) => deleteBookmark(run, actor, input));
}

export async function reorderBookmarksAction(input: { ids: string[]; team: boolean }) {
  return act((run, actor) => reorderBookmarks(run, actor, input));
}
