"use client";

import { useRouter } from "next/navigation";
import { HeadSelect } from "@/components/page-head";
import { salesHrefLive } from "@/lib/sales-channel";
import type { SalesQuery } from "@/lib/sources/sales-overview-model";

export function DsdPartnerFilter({
  query,
  options,
}: {
  query: SalesQuery;
  options: { slug: string; label: string }[];
}) {
  const router = useRouter();
  return (
    <HeadSelect
      label="Distributor"
      value={query.partner ?? ""}
      onChange={(next) => router.push(salesHrefLive(query, { partner: next || null, channel: "dsd" }))}
    >
      <option value="">All distributors</option>
      {options.map((option) => (
        <option key={option.slug} value={option.slug}>
          {option.label}
        </option>
      ))}
    </HeadSelect>
  );
}
