"use client";

import { SingleSelect, useUrlState } from "@/components/directory/directory-toolbar";
import { ALL_REPS } from "@/lib/reps/model";

/** Admins only: whose book to show. */
export function RepPicker({ value, reps }: { value: string | null; reps: string[] }) {
  const { push, pending } = useUrlState();
  return (
    <div className="flex items-center gap-3" aria-busy={pending}>
      <span className="text-sm text-muted">Rep</span>
      <SingleSelect
        label="Rep"
        allLabel="All reps"
        value={value ?? ""}
        options={reps.map((rep) => ({ id: rep, label: rep }))}
        onChange={(next) => push({ rep: next || ALL_REPS })}
      />
    </div>
  );
}
