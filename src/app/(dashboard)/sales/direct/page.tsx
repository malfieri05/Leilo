import type { Metadata } from "next";
import { SalesPage } from "@/app/(dashboard)/sales/sales-page";

export const metadata: Metadata = { title: "Direct" };

export default function DirectSalesPage({ searchParams }: PageProps<"/sales/direct">) {
  return <SalesPage searchParams={searchParams} defaultChannel="direct" />;
}
