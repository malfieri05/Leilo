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
import { InfoTip } from "@/components/info-tip";
import {
  GAP_CHANNELS,
  GAP_FILTER_KEYS,
  GAP_KINDS,
  GAP_TYPES,
  GAP_TYPE_LABELS,
  kindLabel,
  type GapFilters,
  type GapView,
} from "@/lib/pod-gaps/model";
import { GAP_TIPS } from "@/lib/pod-gaps/tips";

export function PodGapsToolbar({
  filters,
  options,
  chips,
}: {
  filters: GapFilters;
  options: GapView["options"];
  chips: FilterChip[];
}) {
  const { push, pending } = useUrlState();
  const same = (values: string[]) => values.map((value) => ({ id: value, label: value }));
  // A new filter starts the list over at the first 100 rows.
  const go = (patch: Record<string, string | null>) => push({ ...patch, limit: null });
  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div className="col-span-2 flex min-w-0 sm:w-72">
          <SearchBox
            q={filters.q}
            placeholder="Search locations, accounts"
            label="Search locations with gaps"
            onSearch={(next) => go({ q: next || null })}
          />
        </div>
        <MultiSelect
          label="Gap type"
          options={GAP_TYPES.map((type) => ({ id: type, label: GAP_TYPE_LABELS[type] }))}
          selected={filters.gap}
          onChange={(next) => go({ gap: next.join(",") || null })}
        />
        <MultiSelect
          label="Product type"
          options={GAP_KINDS.map((kind) => ({ id: kind, label: kindLabel(kind) }))}
          selected={filters.product}
          onChange={(next) => go({ product: next.join(",") || null })}
        />
        <MultiSelect
          label="Channel"
          options={GAP_CHANNELS.map((channel) => ({ id: channel.toLowerCase(), label: channel }))}
          selected={filters.channel.map((channel) => channel.toLowerCase())}
          onChange={(next) => go({ channel: next.join(",") || null })}
        />
        <SingleSelect
          label="Owner"
          allLabel="All owners"
          value={filters.owner}
          options={same(options.owners)}
          onChange={(next) => go({ owner: next || null })}
        />
        <SingleSelect
          label="State"
          allLabel="All states"
          value={filters.state}
          options={same(options.states)}
          onChange={(next) => go({ state: next || null })}
        />
        <MultiSelect
          label="Industry type"
          options={same(options.industries)}
          selected={filters.industry}
          onChange={(next) => go({ industry: next.join(",") || null })}
        />
        <MultiSelect
          label="DSD partner"
          options={options.partners}
          selected={filters.partner}
          onChange={(next) => go({ partner: next.join(",") || null })}
        />
        <SlideToggle
          size="compact"
          label="Which customers"
          className="col-span-2 justify-self-start"
          value={filters.show}
          options={[
            { id: "active" as const, label: "Active" },
            { id: "all" as const, label: "All, with past" },
          ]}
          onChange={(next) => go({ show: next === "active" ? null : next })}
        />
        <span className="col-span-2 flex items-center gap-2 justify-self-start text-sm text-muted">
          Show all never-ordered types
          <SlideToggle
            size="compact"
            label="Show all never-ordered types"
            value={filters.types === "all" ? "on" : "off"}
            options={[
              { id: "off" as const, label: "Off" },
              { id: "on" as const, label: "On" },
            ]}
            onChange={(next) => go({ types: next === "on" ? "all" : null })}
          />
          <InfoTip text={GAP_TIPS.allTypes} ariaLabel="What Show all never-ordered types does" />
        </span>
      </div>
      <FilterChips
        chips={chips}
        clearAll={{ ...Object.fromEntries(GAP_FILTER_KEYS.map((key) => [key, null])), limit: null }}
        onChange={push}
      />
    </div>
  );
}
