"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FloatingTip, useTipDismiss } from "@/components/floating-tip";
import { HUBSPOT_SYNC_HOURS_UTC } from "@/config/sync-schedule";
import {
  SYNC_STALE_HOURS,
  lastScheduledSync,
  missedSync,
  syncAge,
  syncLevel,
  type SyncLevel,
  type SyncStatus,
} from "@/lib/sync-status";

/** A sync is over within this long. An open page asks for the new time then, before the badge could turn amber. */
const RECHECK_MINUTES = 6;

const LEVEL_CLASS: Record<SyncLevel, string> = {
  fresh: "badge-info",
  late: "badge-warning",
  stale: "badge-bad",
};

/** When the numbers were last refreshed. Hover, focus or tap for every source. */
export function SyncBadge({ status }: { status: SyncStatus | null }) {
  const tipId = useId();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const close = useCallback(() => setOpen(false), []);
  useTipDismiss(open, close, anchorRef);
  const router = useRouter();
  const rechecked = useRef(0);
  const syncedAt = status?.hubspotAt ?? null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // A page left open does not know a scheduled sync ran. Ask once per scheduled time.
  useEffect(() => {
    const due = lastScheduledSync(now, RECHECK_MINUTES);
    if (!missedSync(syncedAt, now, RECHECK_MINUTES) || rechecked.current === due) return;
    rechecked.current = due;
    router.refresh();
  }, [now, syncedAt, router]);

  // While new numbers load after a sync, look again each minute so the page switches when they are ready.
  const updating = status?.updating === true;
  useEffect(() => {
    if (!updating) return;
    const timer = window.setTimeout(() => router.refresh(), 60_000);
    return () => window.clearTimeout(timer);
  }, [updating, now, router]);

  if (!status) return null;
  const level = syncLevel(status, now);
  const failed = status.hubspotFailedAt != null;
  const synced = failed ? "Sync failed" : status.hubspotAt ? `Synced ${syncAge(status.hubspotAt, now)}` : "Not synced yet";
  const text = updating && !failed ? `${synced}, updating…` : synced;

  return (
    <span className="relative inline-flex shrink-0">
      <button
        ref={anchorRef}
        type="button"
        aria-describedby={open ? tipId : undefined}
        aria-label={`${text}. Show every sync time.`}
        data-level={level}
        className={`badge ${LEVEL_CLASS[level]} !min-h-8 cursor-default gap-1.5 whitespace-nowrap max-sm:!px-2`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={close}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onClick={() => setOpen(true)}
        suppressHydrationWarning
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden />
        <span className="hidden xl:inline" suppressHydrationWarning>
          {text}
        </span>
        <span className="xl:hidden" suppressHydrationWarning>
          {failed ? "Failed" : updating ? "updating…" : syncAge(status.hubspotAt, now, true)}
        </span>
      </button>
      {open ? (
        <FloatingTip id={tipId} anchorRef={anchorRef} placement="below-end" className="w-[20rem] px-4 py-3 text-xs leading-relaxed text-ink">
          <span className="mb-2 block font-display text-xs font-semibold text-heading">Last synced</span>
          <TimeRow label="HubSpot" at={status.hubspotAt} now={now} />
          <TimeRow label="All HubSpot records" at={status.hubspotCompleteAt} now={now} />
          <TimeRow label="Activities" at={status.activityAt} now={now} />
          <TimeRow label="KEHE stock" at={status.stockAt} now={now} />
          {failed ? (
            <span className="mt-2 block border-t border-line pt-2 text-[color:var(--badge-bad-text)]">
              The last HubSpot sync failed {syncAge(status.hubspotFailedAt, now)}. {status.hubspotError}
            </span>
          ) : null}
          {updating && !failed ? (
            <span className="mt-2 block border-t border-line pt-2">
              New numbers are loading. Pages show the previous numbers until they are ready.
            </span>
          ) : null}
          <span className="mt-2 block border-t border-line pt-2 text-muted">
            HubSpot syncs at {scheduleText()} your time, orders first. A long sync carries on in the next one, and
            &ldquo;All HubSpot records&rdquo; is the last time one reached the end. Amber means a scheduled sync was missed.
            Red means none in {SYNC_STALE_HOURS} hours, or the last one failed.
          </span>
        </FloatingTip>
      ) : null}
    </span>
  );
}

/** "5 AM, 11 AM, 3 PM and 7 PM", in the reader's time zone. */
function scheduleText() {
  const times = HUBSPOT_SYNC_HOURS_UTC.map((hour) => {
    const at = new Date();
    at.setUTCHours(hour, 0, 0, 0);
    return at;
  })
    .sort((a, b) => a.getHours() - b.getHours() || a.getMinutes() - b.getMinutes())
    .map((at) => at.toLocaleTimeString("en-US", { hour: "numeric", minute: at.getMinutes() ? "2-digit" : undefined }));
  return new Intl.ListFormat("en-US").format(times);
}

function TimeRow({ label, at, now }: { label: string; at: string | null; now: number }) {
  return (
    <span className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="text-muted">{label}</span>
      <span className="text-right text-heading">
        {at
          ? `${new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} (${syncAge(at, now)})`
          : "Never"}
      </span>
    </span>
  );
}
