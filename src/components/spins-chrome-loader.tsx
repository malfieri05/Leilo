import { connection } from "next/server";
import { SpinsChrome } from "@/components/spins-chrome";
import { loadSpinsDumps } from "@/lib/sources/spins-overview";
import { parseSpinsQuery } from "@/lib/sources/spins-model";

export async function SpinsChromeLoader({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const query = parseSpinsQuery(await searchParams);
  const dumps = await loadSpinsDumps(query);
  return <SpinsChrome query={query} dumps={dumps} />;
}