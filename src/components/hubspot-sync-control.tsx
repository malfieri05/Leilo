"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { syncSourceAction } from "@/app/(dashboard)/sources/actions";
import { SyncBadge } from "@/components/sync-badge";
import type { SyncStatus } from "@/lib/sync-status";

export function HubSpotSyncControl({
  status: loaded,
  onToast,
}: {
  status: SyncStatus | null;
  onToast: (toast: { message: string; actionLabel?: string; onAction?: () => void }) => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(loaded);
  const [syncing, setSyncing] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    setStatus(loaded);
  }, [loaded]);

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
        router.refresh();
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
      const now = new Date().toISOString();
      setStatus((current) =>
        current && { ...current, hubspotAt: now, hubspotCompleteAt: now, hubspotFailedAt: null, hubspotError: null },
      );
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

  return (
    <div className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        aria-label={syncing ? "Syncing HubSpot" : "Sync HubSpot"}
        aria-busy={syncing}
        disabled={syncing}
        onClick={() => {
          void runSync();
        }}
        className="btn btn-secondary whitespace-nowrap max-sm:h-9 max-sm:w-9 max-sm:!p-0"
      >
        <RefreshIcon spinning={syncing} />
        <span className="hidden sm:inline">{syncing ? "Syncing…" : "Sync HubSpot"}</span>
      </button>
      <SyncBadge status={status} />
    </div>
  );
}

async function callSync() {
  const form = new FormData();
  form.set("source", "hubspot");
  return syncSourceAction(null, form);
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-[18px] w-[18px] ${spinning ? "animate-spin" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16.2 10a6.2 6.2 0 1 1-1.6-4.1" />
      <path d="M16.4 3.8v3.4h-3.4" />
    </svg>
  );
}
