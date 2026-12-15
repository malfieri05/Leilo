"use server";

import { revalidatePath } from "next/cache";
import { grantInvite, revokeInvite } from "@/lib/auth/invited";
import { adminAuth, requireAdmin } from "@/lib/auth/server";

export type UsersActionState = { ok?: boolean; message?: string };

type AuthError = { message?: string; code?: string } | null;

function alreadyExists(error: AuthError) {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  return text.includes("exist");
}

export async function inviteUserAction(_prev: UsersActionState, formData: FormData): Promise<UsersActionState> {
  const session = await requireAdmin();
  if ("error" in session) return { ok: false, message: session.error };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Name and a work email are required." };
  }

  const created = await adminAuth.admin.createUser({ email, name, role: "user" });
  const exists = Boolean(created.error && alreadyExists(created.error));
  if (created.error && !exists) {
    return { ok: false, message: created.error.message || "Could not create that user." };
  }
  await grantInvite(email);

  if (exists) {
    const listed = await adminAuth.admin.listUsers({
      query: { filterField: "email", filterOperator: "eq", filterValue: email, limit: 1 },
    });
    const match = listed.data?.users?.find((user) => user.email?.toLowerCase() === email);
    if (match?.banned && match.id) {
      const restored = await adminAuth.admin.unbanUser({ userId: match.id });
      if (restored.error) return { ok: false, message: restored.error.message || "Could not restore that user." };
    }
  }

  const sent = await adminAuth.signIn.magicLink({ email, callbackURL: "/sales" });
  if (sent.error) return { ok: false, message: sent.error.message || "The sign-in email did not send." };

  revalidatePath("/users");
  return {
    ok: true,
    message: exists ? `Sent another sign-in link to ${email}.` : `Invite sent to ${email}.`,
  };
}

export async function revokeUserAction(_prev: UsersActionState, formData: FormData): Promise<UsersActionState> {
  const session = await requireAdmin();
  if ("error" in session) return { ok: false, message: session.error };

  const userId = String(formData.get("userId") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!userId) return { ok: false, message: "Missing user." };
  if (userId === session.user.id) return { ok: false, message: "You cannot revoke your own access." };

  if (email) await revokeInvite(email);
  const result = await adminAuth.admin.banUser({ userId, banReason: "Access revoked" });
  if (result.error) return { ok: false, message: result.error.message || "Could not revoke access." };

  revalidatePath("/users");
  return { ok: true, message: "Access revoked." };
}
