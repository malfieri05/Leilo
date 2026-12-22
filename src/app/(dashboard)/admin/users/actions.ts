"use server";

import { revalidatePath } from "next/cache";
import { readOwners } from "@/lib/activity/hubspot-read";
import { requireAdmin } from "@/lib/auth/admin";
import { forgetInvite } from "@/lib/auth/invited";
import { publicError } from "@/lib/db";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { sendEmail } from "@/lib/users/email";
import { usersDb } from "@/lib/users/load";
import { inviteEmail, inviteMessage, refusal, type AccessChange } from "@/lib/users/rules";
import { addPerson, logInviteSent, readPeople, removePerson, setAdmin, setOwner, type Run } from "@/lib/users/store";

export type UserActionResult = { ok: boolean; message: string };

const CHANGED = "The list changed while you were working. Check it and try again.";

/** Admin check, rule check, then the write. A Server Action can be called by anyone signed in, so each one does this. */
async function change(
  rawEmail: string,
  what: AccessChange,
  write: (run: Run, actor: string, email: string) => Promise<UserActionResult>,
): Promise<UserActionResult> {
  const actor = await requireAdmin();
  if ("error" in actor) return { ok: false, message: actor.error };
  const email = inviteEmail(String(rawEmail));
  if (!email) return { ok: false, message: "Enter a full email address." };
  try {
    const run = await usersDb();
    if (!run) return { ok: false, message: "The database is not connected." };
    const reason = refusal(actor.email, email, what, await readPeople(run));
    if (reason) return { ok: false, message: reason };
    return await write(run, actor.email, email);
  } catch (error) {
    return { ok: false, message: publicError(error) };
  } finally {
    revalidatePath("/admin/users");
  }
}

export async function inviteUserAction(input: { email: string; name: string; admin: boolean; ownerId: string }) {
  return change(input.email, { kind: "invite" }, async (run, actor, email) => {
    const owner = await ownerFor(input.ownerId);
    if (!owner.ok) return owner;
    const name = String(input.name).trim().slice(0, 120) || null;
    const done = await addPerson(run, actor, { email, name, admin: input.admin === true, ownerId: owner.id, ownerName: owner.name });
    return done ? { ok: true, message: `${email} is invited and can sign in now.` } : { ok: false, message: CHANGED };
  });
}

export async function removeUserAction(rawEmail: string) {
  return change(rawEmail, { kind: "remove" }, async (run, actor, email) => {
    const done = await removePerson(run, actor, email);
    if (done) forgetInvite(email);
    return done ? { ok: true, message: `${email} is removed. Their access ends within a minute.` } : { ok: false, message: CHANGED };
  });
}

export async function setAdminAction(rawEmail: string, on: boolean) {
  return change(rawEmail, { kind: "admin", on: on === true }, async (run, actor, email) => {
    const done = await setAdmin(run, actor, email, on === true);
    return done ? { ok: true, message: `${email} is ${on === true ? "now" : "no longer"} an admin.` } : { ok: false, message: CHANGED };
  });
}

export async function setOwnerAction(rawEmail: string, ownerId: string) {
  return change(rawEmail, { kind: "owner" }, async (run, actor, email) => {
    const owner = await ownerFor(ownerId);
    if (!owner.ok) return owner;
    const done = await setOwner(run, actor, email, owner.id, owner.name);
    if (!done) return { ok: false, message: CHANGED };
    return { ok: true, message: owner.name ? `${email} opens ${owner.name}'s accounts.` : `${email} is matched by email.` };
  });
}

export async function sendInviteAction(rawEmail: string) {
  return change(rawEmail, { kind: "send" }, async (run, actor, email) => {
    const sent = await sendEmail({ to: email, ...inviteMessage(email) });
    if (!sent.ok) return sent;
    await logInviteSent(run, actor, email);
    return { ok: true, message: `Invite emailed to ${email}.` };
  });
}

/** An owner HubSpot lists, or none. Read-only. */
async function ownerFor(rawId: string): Promise<{ ok: true; id: string | null; name: string | null } | { ok: false; message: string }> {
  const id = String(rawId).trim();
  if (!id) return { ok: true, id: null, name: null };
  const token = hubspotAccessToken();
  const owner = token ? (await readOwners(token)).find((entry) => entry.id === id) : undefined;
  return owner ? { ok: true, id, name: owner.name } : { ok: false, message: "HubSpot does not list that owner right now. Try again." };
}
