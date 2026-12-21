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
import {
  DISTRIBUTOR_KIND_LABELS,
  DISTRIBUTOR_STATUSES,
  DISTRIBUTOR_STATUS_LABELS,
  type DistributorKind,
  type DistributorStatus,
} from "@/lib/directory/types";

const KINDS = (Object.keys(DISTRIBUTOR_KIND_LABELS) as DistributorKind[]).map((id) => ({
  id,
  label: DISTRIBUTOR_KIND_LABELS[id],
}));

type StatusChoice = DistributorStatus | "all" | "mixed";

const STATUS_OPTIONS: { id: StatusChoice; label: string }[] = [
  { id: "all", label: "All" },
  ...DISTRIBUTOR_STATUSES.map((id) => ({ id, label: DISTRIBUTOR_STATUS_LABELS[id] })),
];

export const CLEAR_DISTRIBUTOR_FILTERS: Record<string, string | null> = {
  q: null,
  kind: null,
  status: null,
  state: null,
  owner: null,
};

export function DistributorToolbar({
  chips,
  q,
  kind,
  status,
  state,
  owner,
  states,
  owners,
}: {
  chips: FilterChip[];
  q: string;
  kind: DistributorKind[];
  status: DistributorStatus[];
  state: string;
  owner: string;
  states: { id: string; label: string }[];
  owners: string[];
}) {
  const { push, pending } = useUrlState();
  const choice: StatusChoice =
    status.length === DISTRIBUTOR_STATUSES.length ? "all" : status.length === 1 ? status[0] : "mixed";

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-3">
        <SlideToggle
          size="raised"
          label="Distributor status"
          className="max-sm:gap-1.5 max-sm:[&>button]:!px-3 max-sm:[&>button]:!text-[11px]"
          value={choice}
          options={STATUS_OPTIONS}
          // Active is the default, so it stays out of the URL.
          onChange={(next) => push({ status: next === "active" ? null : next })}
        />
        <SearchBox
          q={q}
          placeholder="Search distributors or territories"
          label="Search distributors or territories"
          onSearch={(next) => push({ q: next || null })}
        />
      </div>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <MultiSelect
          label="Type"
          options={KINDS}
          selected={kind}
          onChange={(next) => push({ kind: next.join(",") || null })}
        />
        <SingleSelect
          label="State / territory"
          allLabel="All territories"
          value={state}
          options={states}
          onChange={(next) => push({ state: next || null })}
        />
        <SingleSelect
          label="Owner"
          allLabel="All owners"
          value={owner}
          options={owners.map((value) => ({ id: value, label: value }))}
          onChange={(next) => push({ owner: next || null })}
        />
      </div>
      <FilterChips chips={chips} clearAll={CLEAR_DISTRIBUTOR_FILTERS} onChange={push} />
    </div>
  );
}
