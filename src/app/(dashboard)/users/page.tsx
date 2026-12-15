import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsersPanel, type ListedUser } from "@/app/(dashboard)/users/users-panel";
import { adminAuth, requireAdmin } from "@/lib/auth/server";
import { sessionRole } from "@/lib/auth/session-cookie";

export const metadata: Metadata = { title: "Users" };
export const instant = false;

export default async function UsersPage() {
  const session = await requireAdmin();
  if ("error" in session) redirect("/sales");

  const listed = await adminAuth.admin.listUsers({
    query: { limit: 100, sortBy: "name", sortDirection: "asc" },
  });
  if (listed.error) {
    return <p className="text-sm text-heading">{listed.error.message || "Could not load users."}</p>;
  }

  const users: ListedUser[] = (listed.data?.users ?? []).flatMap((user) => {
    const email = user.email?.trim() ?? "";
    const id = user.id?.trim() ?? "";
    if (!email || !id) return [];
    return [
      {
        id,
        email,
        name: user.name?.trim() || email,
        role: sessionRole(email),
        banned: Boolean(user.banned),
      },
    ];
  });

  return <UsersPanel users={users} selfId={session.user.id} />;
}
