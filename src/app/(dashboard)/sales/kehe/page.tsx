import type { Metadata } from "next";
import { SalesPage } from "@/app/(dashboard)/sales/sales-page";

export const metadata: Metadata = { title: "KEHE" };

export default function KeheSalesPage({ searchParams }: PageProps<"/sales/kehe">) {
  return <SalesPage searchParams={searchParams} defaultChannel="kehe" />;
}
