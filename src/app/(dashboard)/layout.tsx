import { DashboardShell } from "@/components/dashboard-shell";
import { isAdminEmail } from "@/lib/auth/admin";
import { getSessionUser } from "@/lib/auth/server";
import { loadSyncStatus } from "@/lib/sources/hubspot-last-sync";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [{ user, admin }, syncStatus] = await Promise.all([viewer(), loadSyncStatus()]);
  return (
    <DashboardShell user={user} admin={admin} syncStatus={syncStatus}>
      {children}
    </DashboardShell>
  );
}

/** Only decides whether the menu shows admin pages, so a failed check hides them instead of breaking every page. */
async function viewer() {
  const user = await getSessionUser();
  return { user, admin: user ? await isAdminEmail(user.email).catch(() => false) : false };
}
