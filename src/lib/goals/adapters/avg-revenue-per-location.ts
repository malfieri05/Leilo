import type { Sql } from "@/lib/db";
import { avgRevenuePerLocation } from "@/lib/run-rate-load";

/**
 * Average revenue per location for the Goals page, a year's worth: the shared `avgRevenuePerLocation()` (run-rate-load.ts),
 * the same figure as on the other pages, × 12. Every location counts at its own run rate: the last 12 full months ÷ 12
 * after a year as a customer, else its revenue ÷ months since the first order; under 60 days and no revenue in the
 * window are left out. Established = first paid order 12+ full months before `asOf`. All territories together.
 *
 * Called inside the Goals facts cache, under `withGeneration`, so the shared result for the data version is reused.
 */
export type AvgRevenuePerLocation = {
  all: number | null;
  established: number | null;
  locations: number;
  establishedLocations: number;
};

export async function goalAvgRevenuePerLocation(input: { sql: Sql; organizationId: string; asOf: string }): Promise<AvgRevenuePerLocation> {
  const average = await avgRevenuePerLocation({ territory: "nationwide", asOf: input.asOf });
  return {
    all: average?.annual ?? null,
    established: average?.established.annual ?? null,
    locations: average?.counted ?? 0,
    establishedLocations: average?.established.counted ?? 0,
  };
}
