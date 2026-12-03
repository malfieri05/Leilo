import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { SalesPage } from "@/app/(dashboard)/sales/sales-page";
import { salesRollupRedirect } from "@/lib/sales-channel";

export const metadata: Metadata = { title: "Sales Overview" };

export default async function SalesOverviewPage({ searchParams }: PageProps<"/sales">) {
  const params = await searchParams;
  const destination = salesRollupRedirect(params);
  if (destination) redirect(destination);
  return <SalesPage searchParams={Promise.resolve(params)} defaultChannel="all" />;
}
