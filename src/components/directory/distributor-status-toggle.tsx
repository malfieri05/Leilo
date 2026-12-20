"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SlideToggle } from "@/components/slide-toggle";
import { DISTRIBUTOR_STATUS_LABELS, type DistributorStatus } from "@/lib/directory/types";

const OPTIONS = (Object.keys(DISTRIBUTOR_STATUS_LABELS) as DistributorStatus[]).map((id) => ({
  id,
  label: DISTRIBUTOR_STATUS_LABELS[id],
}));

/** Active / Past / Prospect, kept in the URL as ?status= so the view can be shared. Active is the default. */
export function DistributorStatusToggle({ value }: { value: DistributorStatus }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  return (
    <div className={pending ? "opacity-70" : ""}>
      <SlideToggle
        label="Distributor status"
        value={value}
        options={OPTIONS}
        onChange={(next) => {
          const params = new URLSearchParams(searchParams.toString());
          if (next === "active") params.delete("status");
          else params.set("status", next);
          params.delete("page");
          const text = params.toString();
          startTransition(() => router.push(text ? `${pathname}?${text}` : pathname));
        }}
      />
    </div>
  );
}
