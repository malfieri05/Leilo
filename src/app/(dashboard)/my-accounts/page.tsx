import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { MyAccounts } from "@/components/reps/my-accounts";
import { loadMyAccounts } from "@/lib/reps/view";

export const metadata: Metadata = { title: "My Accounts" };

export default function MyAccountsPage({ searchParams }: PageProps<"/my-accounts">) {
  return (
    <Suspense fallback={<DirectoryLoading title="My Accounts" />}>
      <MyAccountsResults searchParams={searchParams} />
    </Suspense>
  );
}

async function MyAccountsResults({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const input = await searchParams;
  const result = await loadMyAccounts(input);
  const notice = stateNotice(result.state === "ready" ? { state: "ready", data: null } : result, "My Accounts");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const { scope, ...view } = result;
  return (
    <MyAccounts
      {...view}
      input={input}
      region={scope.region}
      periodLabel={scope.periodLabel}
      today={scope.today}
      asOf={scope.asOf}
    />
  );
}
