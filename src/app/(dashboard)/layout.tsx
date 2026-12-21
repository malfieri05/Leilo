import { DashboardShell } from "@/components/dashboard-shell";
import { getSessionUser } from "@/lib/auth/server";
import { loadSyncStatus } from "@/lib/sources/hubspot-last-sync";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [user, syncStatus] = await Promise.all([getSessionUser(), loadSyncStatus()]);
  return (
    <DashboardShell user={user} syncStatus={syncStatus}>
      {children}
    </DashboardShell>
  );
}
