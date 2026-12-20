"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { syncSourceAction } from "@/app/(dashboard)/sources/actions";

const DAY_MS = 24 * 60 * 60 * 1000;

export function HubSpotSyncControl({
  initialSyncedAt,
  onToast,
}: {
  initialSyncedAt: string | null;
  onToast: (toast: { message: string; actionLabel?: string; onAction?: () => void }) => void;
}) {
  const router = useRouter();
  const [syncedAt, setSyncedAt] = useState(initialSyncedAt);
  const [syncing, setSyncing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lock = useRef(false);

  useEffect(() => {
    setSyncedAt(initialSyncedAt);
  }, [initialSyncedAt]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function runSync() {
    if (lock.current) return;
    lock.current = true;
    setSyncing(true);
    try {
      let hops = 0;
      let result = await callSync();
      while (result?.ok && result.continue && hops < 20) {
        hops += 1;
        result = await callSync();
      }
      if (!result || !result.ok) {
        onToast({
          message: result?.message || "HubSpot sync failed.",
          actionLabel: "Retry",
          onAction: () => {
            void runSync();
          },
        });
        return;
      }
      if (result.continue) {
        onToast({
          message: "HubSpot sync is still running. Try again.",
          actionLabel: "Retry",
          onAction: () => {
            void runSync();
          },
        });
        return;
      }
      setSyncedAt(new Date().toISOString());
      onToast({ message: "HubSpot synced" });
      router.refresh();
    } catch {
      onToast({
        message: "HubSpot sync failed.",
        actionLabel: "Retry",
        onAction: () => {
          void runSync();
        },
      });
    } finally {
      lock.current = false;
      setSyncing(false);
    }
  }

  const stamp = syncedAt ? Date.parse(syncedAt) : NaN;
  const stale = Number.isFinite(stamp) && now - stamp > DAY_MS;
  const label = syncedAt && Number.isFinite(stamp) ? `Synced ${relativeTime(stamp, now)}` : "Not synced yet";
  const exact = syncedAt && Number.isFinite(stamp) ? new Date(stamp).toLocaleString() : undefined;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        aria-label={syncing ? "Syncing HubSpot" : "Sync HubSpot"}
        aria-busy={syncing}
        title={exact}
        disabled={syncing}
        onClick={() => {
          void runSync();
        }}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/20 px-3 py-1.5 text-sm text-on-chrome transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime disabled:opacity-60"
      >
        <RefreshIcon spinning={syncing} />
        <span className="hidden sm:inline">{syncing ? "Syncing…" : "Sync HubSpot"}</span>
      </button>
      <p
        className={`hidden max-w-[9.5rem] truncate text-xs lg:block ${stale ? "text-warm" : "text-on-chrome/65"}`}
        title={exact}
      >
        {label}
      </p>
    </div>
  );
}

async function callSync() {
  const form = new FormData();
  form.set("source", "hubspot");
  return syncSourceAction(null, form);
}

function relativeTime(stamp: number, now: number) {
  const minutes = Math.max(0, Math.round((now - stamp) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-4 w-4 ${spinning ? "animate-spin" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16.2 10a6.2 6.2 0 1 1-1.6-4.1" />
      <path d="M16.4 3.8v3.4h-3.4" />
    </svg>
  );
}
