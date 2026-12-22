"use client";

import { useUrlState } from "@/components/directory/directory-toolbar";
import { HeadSelect, PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";
import { NEW_CUSTOMER_WINDOWS } from "@/config/new-customers";
import { NC_CHANNELS, type NcFilters, type NcView } from "@/lib/new-customers/model";
import { regionKeys, regionLabel } from "@/lib/sources/sales-overview-model";

/** Every key the header writes, for "Clear filters". */
export const NC_FILTER_KEYS = ["region", "channel", "owner", "state", "industry", "partner"] as const;

/** One row: title, the 30 / 60 / 90 day toggle, and the filters. Every choice lives in the URL. */
export function NcHead({ filters, options }: { filters: NcFilters; options: NcView["options"] }) {
  const { push, pending } = useUrlState();
  const pick = (key: string) => (next: string) => push({ [key]: next || null });
  return (
    <PageHead>
      <div className="flex items-center gap-2" aria-busy={pending}>
        <SlideToggle
          size="compact"
          label="Window"
          value={String(filters.days)}
          options={NEW_CUSTOMER_WINDOWS.map((days) => ({ id: String(days), label: `${days} days` }))}
          onChange={(next) => push({ days: next === String(NEW_CUSTOMER_WINDOWS[0]) ? null : next })}
        />
      </div>
      <HeadSelect fit label="Region" value={filters.region === "nationwide" ? "" : filters.region} onChange={pick("region")}>
        {regionKeys.map((key) => (
          <option key={key} value={key === "nationwide" ? "" : key}>
            {regionLabel(key)}
          </option>
        ))}
      </HeadSelect>
      <HeadSelect fit label="Channel" value={filters.channel[0]?.toLowerCase() ?? ""} onChange={pick("channel")}>
        <option value="">Channel</option>
        {NC_CHANNELS.map((channel) => (
          <option key={channel} value={channel.toLowerCase()}>
            {channel}
          </option>
        ))}
      </HeadSelect>
      <HeadSelect fit label="Owner" value={filters.owner} onChange={pick("owner")}>
        <option value="">Owner</option>
        {withValue(options.owners, filters.owner).map((owner) => (
          <option key={owner} value={owner}>
            {owner}
          </option>
        ))}
      </HeadSelect>
      <HeadSelect fit label="State" value={filters.state} onChange={pick("state")}>
        <option value="">State</option>
        {withValue(options.states, filters.state).map((state) => (
          <option key={state} value={state}>
            {state}
          </option>
        ))}
      </HeadSelect>
      <HeadSelect fit label="Industry Type" value={filters.industry[0] ?? ""} onChange={pick("industry")}>
        <option value="">Industry Type</option>
        {withValue(options.industries, filters.industry[0] ?? "").map((industry) => (
          <option key={industry} value={industry}>
            {industry}
          </option>
        ))}
      </HeadSelect>
      <HeadSelect fit label="DSD partner" value={filters.partner[0] ?? ""} onChange={pick("partner")}>
        <option value="">DSD partner</option>
        {options.partners.map((partner) => (
          <option key={partner.id} value={partner.id}>
            {partner.label}
          </option>
        ))}
      </HeadSelect>
    </PageHead>
  );
}

/** A value from a shared link stays pickable even when no row has it in this window. */
function withValue(values: string[], value: string) {
  return value && !values.includes(value) ? [value, ...values] : values;
}
