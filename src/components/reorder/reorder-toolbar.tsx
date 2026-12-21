"use client";

import {
  FilterChips,
  MultiSelect,
  SearchBox,
  SingleSelect,
  useUrlState,
  type FilterChip,
} from "@/components/directory/directory-toolbar";
import { SlideToggle } from "@/components/slide-toggle";
import { REORDER_CHANNELS, type ReorderFilters, type ReorderView } from "@/lib/reorder/model";

/** Every key this toolbar writes. Region has its own control and stays. */
export const REORDER_FILTER_KEYS = ["q", "channel", "owner", "state", "industry", "partner", "age"] as const;

export function ReorderToolbar({
  filters,
  options,
  chips,
}: {
  filters: ReorderFilters;
  options: ReorderView["options"];
  chips: FilterChip[];
}) {
  const { push, pending } = useUrlState();
  const same = (values: string[]) => values.map((value) => ({ id: value, label: value }));
  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div className="col-span-2 flex min-w-0 sm:w-72">
          <SearchBox
            q={filters.q}
            placeholder="Search locations, accounts"
            label="Search overdue locations"
            onSearch={(next) => push({ q: next || null })}
          />
        </div>
        <MultiSelect
          label="Channel"
          options={REORDER_CHANNELS.map((channel) => ({ id: channel.toLowerCase(), label: channel }))}
          selected={filters.channel.map((channel) => channel.toLowerCase())}
          onChange={(next) => push({ channel: next.join(",") || null })}
        />
        <SingleSelect
          label="Owner"
          allLabel="All owners"
          value={filters.owner}
          options={same(options.owners)}
          onChange={(next) => push({ owner: next || null })}
        />
        <SingleSelect
          label="State"
          allLabel="All states"
          value={filters.state}
          options={same(options.states)}
          onChange={(next) => push({ state: next || null })}
        />
        <MultiSelect
          label="Industry type"
          options={same(options.industries)}
          selected={filters.industry}
          onChange={(next) => push({ industry: next.join(",") || null })}
        />
        <MultiSelect
          label="DSD partner"
          options={options.partners}
          selected={filters.partner}
          onChange={(next) => push({ partner: next.join(",") || null })}
        />
        <SlideToggle
          size="compact"
          label="Time since the last order"
          className="col-span-2 justify-self-start"
          value={filters.age || "all"}
          options={[
            { id: "all" as const, label: "All" },
            { id: "recent" as const, label: "Under 180 days" },
            { id: "past" as const, label: "Past (180+)" },
          ]}
          onChange={(next) => push({ age: next === "all" ? null : next })}
        />
      </div>
      <FilterChips
        chips={chips}
        clearAll={Object.fromEntries(REORDER_FILTER_KEYS.map((key) => [key, null]))}
        onChange={push}
      />
    </div>
  );
}
