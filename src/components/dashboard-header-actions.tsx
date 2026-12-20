"use client";

import { useState } from "react";
import { ExportMenu } from "@/components/export-menu";
import { HeaderToast, type HeaderToastState } from "@/components/header-toast";
import { HubSpotSyncControl } from "@/components/hubspot-sync-control";
import { ThemeIconToggle } from "@/components/theme-toggle";

export function DashboardHeaderActions({ hubspotSyncedAt }: { hubspotSyncedAt: string | null }) {
  const [toast, setToast] = useState<HeaderToastState>(null);

  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <HubSpotSyncControl
          initialSyncedAt={hubspotSyncedAt}
          onToast={(next) => setToast(next)}
        />
        <ExportMenu onToast={(next) => setToast(next)} />
        <ThemeIconToggle />
      </div>
      <HeaderToast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
