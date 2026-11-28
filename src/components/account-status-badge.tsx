import { accountStatusLabel, type AccountStatusId } from "@/lib/sources/account-status";

const styles: Record<AccountStatusId, string> = {
  active: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  "at-risk": "bg-orange-100 text-orange-800 ring-orange-300",
  past: "bg-red-100 text-red-800 ring-red-300",
  prospect: "bg-yellow-100 text-yellow-900 ring-yellow-400",
};

export function AccountStatusBadge({ status }: { status: AccountStatusId }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ring-1 ring-inset ${styles[status]}`}
    >
      {accountStatusLabel(status)}
    </span>
  );
}