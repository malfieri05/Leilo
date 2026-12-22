import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading } from "@/components/directory/directory-ui";
import { Panel } from "@/components/panel";
import { UsersPage } from "@/components/users/users-page";
import { requireAdmin } from "@/lib/auth/admin";
import { emailReady } from "@/lib/users/email";
import { loadUsers } from "@/lib/users/load";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<DirectoryLoading title="Users" />}>
      <UsersResults />
    </Suspense>
  );
}

async function UsersResults() {
  await connection();
  const actor = await requireAdmin();
  if ("error" in actor) {
    return (
      <Panel title="Not authorized" csv={false}>
        <p className="text-sm text-muted">{actor.error} Ask an admin if you need someone invited.</p>
      </Panel>
    );
  }
  const data = await loadUsers();
  if (data.state !== "ready") {
    return (
      <Panel title="Users" csv={false}>
        <p className="text-sm text-hibiscus">{data.message}</p>
      </Panel>
    );
  }
  return <UsersPage me={actor.email} people={data.people} log={data.log} owners={data.owners} emailReady={emailReady()} />;
}
