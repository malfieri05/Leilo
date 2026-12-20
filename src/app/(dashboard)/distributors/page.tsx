import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { DistributorDirectory } from "@/components/directory/distributor-directory";
import { getDistributors } from "@/lib/directory";
import { applyDirectoryPrefs, prefsCookieName } from "@/lib/directory/columns";
import { parseDirectoryScope, parseDistributorFilters } from "@/lib/directory/params";

export const metadata: Metadata = { title: "Distributors" };

export default function DistributorsPage({ searchParams }: PageProps<"/distributors">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Distributors" />}>
      <DistributorResults searchParams={searchParams} />
    </Suspense>
  );
}

async function DistributorResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const store = await cookies();
  const { input, columns } = applyDirectoryPrefs(
    raw,
    "distributors",
    store.get(prefsCookieName("distributors"))?.value,
  );
  const { scope } = parseDirectoryScope(input, new Date());
  const result = await getDistributors({ scope, filters: parseDistributorFilters(input) });
  const notice = stateNotice(result, "Distributors");
  if (notice) return notice;
  if (result.state !== "ready") return null;

  return <DistributorDirectory page={result.data} input={raw} columns={columns} />;
}
