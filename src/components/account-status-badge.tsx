import { customerTypeLabel, customerTypeTone } from "@/lib/sources/account-status-model";

const tones = {
  current: "badge-good",
  "at-risk": "badge-warning",
  past: "badge-bad",
  prospect: "badge-info",
  other: "badge-neutral",
} as const;

export function AccountStatusBadge({ status }: { status: string }) {
  const label = customerTypeLabel(status);
  if (!label || label === "No type") return null;
  return (
    <span
      className={`badge shrink-0 ${tones[customerTypeTone(label)]}`}
    >
      {label}
    </span>
  );
}
