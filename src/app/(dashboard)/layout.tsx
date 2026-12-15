import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { resolveSession } from "@/lib/auth/server";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await resolveSession();
  if (session.status === "denied") redirect("/login?error=denied");
  if (session.status !== "ok") redirect("/login");
  return <DashboardShell user={session.user}>{children}</DashboardShell>;
}
