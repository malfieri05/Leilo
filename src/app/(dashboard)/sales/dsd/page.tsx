import type { Metadata } from "next";
import { SalesPage } from "@/app/(dashboard)/sales/sales-page";

export const metadata: Metadata = { title: "DSD" };

export default function DsdSalesPage({ searchParams }: PageProps<"/sales/dsd">) {
  return <SalesPage searchParams={searchParams} defaultChannel="dsd" />;
}
