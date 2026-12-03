import type { Metadata } from "next";
import { SalesPage } from "@/app/(dashboard)/sales/sales-page";

export const metadata: Metadata = { title: "UNFI" };

export default function UnfiSalesPage({ searchParams }: PageProps<"/sales/unfi">) {
  return <SalesPage searchParams={searchParams} defaultChannel="unfi" />;
}