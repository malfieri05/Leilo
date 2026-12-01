import { DashboardShell } from "@/components/dashboard-shell";
import { getSessionUser } from "@/lib/auth/server";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return <DashboardShell user={user}>{children}</DashboardShell>;
}
