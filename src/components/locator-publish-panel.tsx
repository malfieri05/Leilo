"use client";

import { useActionState } from "react";
import { publishStoreLocatorAction } from "@/app/(dashboard)/locator/actions";
import { Panel } from "@/components/panel";
import type { SyncState } from "@/lib/sources/types";

export function LocatorPublishPanel({
  activeCount,
  activeDays,
  total,
  publishTab,
  sheetUrl,
}: {
  activeCount: number;
  activeDays: number;
  total: number;
  publishTab: string;
  sheetUrl: string | null;
}) {
  const [state, formAction, pending] = useActionState(publishStoreLocatorAction, null as SyncState);

  return (
    <Panel title="Consumer Find Us export" action={`${activeCount} active`}>
      <p className="text-sm text-muted">
        Doors with a paid order in the last <strong className="font-medium text-heading">{activeDays} days</strong> across
        Direct, KEHE, DSD, and UNFI (ARK Brain rule). Publish writes them to the{" "}
        <code className="text-xs">{publishTab}</code> tab on the locator workbook — wire that tab to leilo.com Find Us.
        This is manual; run it after syncing orders and the master locations sheet.
      </p>
      <p className="mt-2 text-sm text-muted">
        Master list: {total.toLocaleString("en-US")} doors · eligible now: {activeCount.toLocaleString("en-US")}. The
        service account needs <strong className="font-medium text-heading">Editor</strong> on the spreadsheet.
      </p>
      {sheetUrl ? (
        <p className="mt-2 text-sm">
          <a href={sheetUrl} target="_blank" rel="noreferrer" className="font-medium text-lagoon underline-offset-2 hover:underline">
            Open locator workbook
          </a>
        </p>
      ) : null}
      <form action={formAction} className="mt-4">
        <button
          type="submit"
          disabled={pending || activeCount === 0}
          className="rounded-lg border border-line bg-paper px-4 py-2 text-sm font-medium text-heading transition hover:border-lagoon hover:bg-foam disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Publishing…" : `Publish ${activeCount} doors to sheet`}
        </button>
      </form>
      {state?.message ? (
        <p className={`mt-3 text-sm ${state.ok ? "text-heading" : "text-hibiscus"}`}>{state.message}</p>
      ) : null}
    </Panel>
  );
}