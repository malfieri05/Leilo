import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { formatCount, formatDay } from "@/components/directory/format";
import type { NcBadge } from "@/lib/new-customers/model";
import { NC_TIPS } from "@/lib/new-customers/tips";

/**
 * "New customer" and "New to [channel]" on account and location pages, for 90 days after the first order.
 * A chain also shows how many of its locations are new. Nothing shows when there is nothing new.
 */
export function NewCustomerBadges({ badges, newLocations = 0 }: { badges: NcBadge[]; newLocations?: number }) {
  if (!badges.length && !newLocations) return null;
  return (
    <>
      {badges.map((badge) => (
        <Link
          key={badge.kind === "new" ? "new" : badge.channel}
          href="/new-customers?days=90"
          className="badge badge-good hover:underline"
          title={`First ${badge.kind === "new" ? "" : `${badge.channel} `}order ${formatDay(badge.since)}`}
        >
          {badge.kind === "new" ? "New customer" : `New to ${badge.channel}`} · since {formatDay(badge.since)}
        </Link>
      ))}
      {newLocations ? (
        <Link href="/new-customers?days=90" className="badge badge-good hover:underline">
          {formatCount(newLocations)} new location{newLocations === 1 ? "" : "s"} in 90 days
        </Link>
      ) : null}
      <InfoTip text={NC_TIPS.badge} ariaLabel="How new customer badges are set" />
    </>
  );
}
