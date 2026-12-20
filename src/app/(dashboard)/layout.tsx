import { DashboardShell } from "@/components/dashboard-shell";
import { getSessionUser } from "@/lib/auth/server";
import { loadHubSpotLastSync } from "@/lib/sources/hubspot-last-sync";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [user, hubspotSyncedAt] = await Promise.all([getSessionUser(), loadHubSpotLastSync()]);
  return (
    <DashboardShell user={user} hubspotSyncedAt={hubspotSyncedAt}>
      {children}
    </DashboardShell>
  );
}
