import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { DirectoryLoading, stateNotice } from "@/components/directory/directory-ui";
import { NcHead } from "@/components/new-customers/nc-head";
import { NewCustomers } from "@/components/new-customers/new-customers";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import { ncView, parseNcFilters } from "@/lib/new-customers/model";
import { loadPartnerHrefs } from "@/lib/reorder/partner-links";
import { todayIso } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "New Customers" };

export default function NewCustomersPage({ searchParams }: PageProps<"/new-customers">) {
  return (
    <Suspense fallback={<DirectoryLoading title="New Customers" />}>
      <NewCustomersResults searchParams={searchParams} />
    </Suspense>
  );
}

async function NewCustomersResults({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const input = await searchParams;
  const [result, partnerHrefs] = await Promise.all([loadNewCustomerSnapshot(todayIso()), loadPartnerHrefs()]);
  const notice = stateNotice(result, "New Customers");
  if (notice) return notice;
  if (result.state !== "ready") return null;
  const filters = parseNcFilters(input);
  const view = ncView(result.data, filters);
  return (
    <>
      <NcHead filters={filters} options={view.options} />
      <NewCustomers
        snapshot={{ today: result.data.today, loadedThrough: result.data.loadedThrough }}
        view={view}
        filters={filters}
        input={input}
        partnerHrefs={partnerHrefs}
      />
    </>
  );
}
