import { DashboardShell } from "@/components/dashboard-shell";
import { getSessionViewer } from "@/lib/auth/server";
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

/** "admin" only decides whether the menu shows admin pages. The admin pages themselves check the list again. */
function viewer() {
  return getSessionViewer();
}
