"use client";

import { SpinsFilters } from "@/components/spins-filters";
import { type SpinsDumpOption, type SpinsQuery } from "@/lib/sources/spins-model";

export function SpinsChrome({ query, dumps }: { query: SpinsQuery; dumps: SpinsDumpOption[] }) {
  return <SpinsFilters query={query} dumps={dumps} />;
}