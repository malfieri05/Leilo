import { GOAL_EDITOR_ROLES } from "@/config/goals";
import { requireAdmin } from "@/lib/auth/admin";
import { normalizedEmail } from "@/lib/auth/invited";
import { getSessionUser } from "@/lib/auth/server";

/** The signed-in person's email when they may edit goals. Every goal Server Action starts with this. */
export async function mayEditGoals(): Promise<{ email: string } | { error: string }> {
  if (GOAL_EDITOR_ROLES.includes("member")) {
    const user = await getSessionUser();
    return user ? { email: normalizedEmail(user.email) } : { error: "Sign in to continue." };
  }
  const admin = await requireAdmin();
  if (!("error" in admin)) return admin;
  return { error: (await getSessionUser()) ? "Only admins can edit goals." : admin.error };
}
