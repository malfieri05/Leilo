"use client";

import { useUrlState } from "@/components/directory/directory-toolbar";
import { HeadSelect } from "@/components/page-head";
import { ALL_REPS } from "@/lib/reps/model";

/** Admins only: whose book to show. */
export function RepPicker({ value, reps }: { value: string | null; reps: string[] }) {
  const { push } = useUrlState();
  return (
    <HeadSelect label="Rep" value={value ?? ""} onChange={(next) => push({ rep: next || ALL_REPS })}>
      <option value="">All reps</option>
      {reps.map((rep) => (
        <option key={rep} value={rep}>
          {rep}
        </option>
      ))}
    </HeadSelect>
  );
}
