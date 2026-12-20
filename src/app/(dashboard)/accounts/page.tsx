import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryList } from "@/components/directory/directory-list";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { getAccounts, getLocations } from "@/lib/directory";
import { applyDirectoryPrefs, prefsCookieName } from "@/lib/directory/columns";
import { parseDirectoryFilters, parseDirectoryLevel, parseDirectoryScope } from "@/lib/directory/params";
import type { AccountRow, DirectoryFilters, DirectoryLevel, DirectoryScope, ListPage, Loaded, LocationRow } from "@/lib/directory/types";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsDirectoryPage({ searchParams }: PageProps<"/accounts">) {
  return (
    <Suspense fallback={<DirectoryLoading title="Accounts" />}>
      <DirectoryResults searchParams={searchParams} />
    </Suspense>
  );
}

function load(
  level: DirectoryLevel,
  scope: DirectoryScope,
  filters: DirectoryFilters,
): Promise<Loaded<ListPage<AccountRow | LocationRow>>> {
  return level === "locations" ? getLocations({ scope, filters }) : getAccounts({ scope, filters });
}

async function DirectoryResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const level = parseDirectoryLevel(raw);
  const store = await cookies();
  const { input, columns } = applyDirectoryPrefs(raw, level, store.get(prefsCookieName(level))?.value);
  const { scope } = parseDirectoryScope(input, new Date());
  let filters = parseDirectoryFilters(input, level);

  let result = await load(level, scope, filters);
  // A shared link can point past the last page once the data changes. Land on the last page instead of an empty one.
  if (result.state === "ready") {
    const lastPage = Math.max(1, Math.ceil(result.data.total / result.data.pageSize));
    if (filters.page > lastPage) {
      filters = { ...filters, page: lastPage };
      result = await load(level, scope, filters);
    }
  }
  const notice = stateNotice(result, level === "accounts" ? "Accounts" : "Locations");
  if (notice) return notice;
  if (result.state !== "ready") return null;

  return <DirectoryList base="/accounts" level={level} page={result.data} input={raw} columns={columns} />;
}
