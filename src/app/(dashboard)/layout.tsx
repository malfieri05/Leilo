import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DashboardShell } from "@/components/dashboard-shell";
import { resolveSession } from "@/lib/auth/server";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const session = await resolveSession();
  if (session.status === "denied") redirect("/login?error=denied");
  if (session.status !== "ok") redirect("/login");
  return <DashboardShell user={session.user}>{children}</DashboardShell>;
}
