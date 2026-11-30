"use client";

import { usePathname, useRouter } from "next/navigation";
import { channelAccent } from "@/lib/sales-channel-theme";
import { salesQueryString, type SalesQuery } from "@/lib/sources/sales-overview-model";

export function DsdPartnerFilter({
  query,
  options,
}: {
  query: SalesQuery;
  options: { slug: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const accent = channelAccent("dsd");

  return (
    <div className={`mb-4 rounded-xl border px-4 py-3 ${accent.metaBox}`}>
      <label className="flex flex-wrap items-center gap-3 text-sm text-ink">
        <span className="font-medium">Distributor</span>
        <select
          value={query.partner ?? ""}
          onChange={(event) => {
            const partner = event.target.value || null;
            router.push(`${pathname}${salesQueryString(query, { partner, channel: "dsd" })}`);
          }}
          className="rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"
        >
          <option value="">All DSD</option>
          {options.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}