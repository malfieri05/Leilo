import { redirect } from "next/navigation";
import { fillInventoryHref } from "@/lib/sales-channel";
import { parseSalesQuery } from "@/lib/sources/sales-overview-model";

/** Old Sales Overview child path → top-level Fill Rate / Inventory tab. */
export default async function FillInventoryRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { query } = parseSalesQuery({ ...params, channel: "kehe" });
  redirect(fillInventoryHref(query));
}
