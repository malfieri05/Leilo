"use client";

import { useState } from "react";
import { SlideToggle } from "@/components/slide-toggle";
import type { SymboCallRow, SymboWindow } from "@/lib/symbo/call-metrics";

const OPTIONS: { id: SymboWindow; label: string }[] = [
  { id: "day", label: "Today" },
  { id: "week", label: "7 days" },
  { id: "month", label: "30 days" },
];

export function SymboCallWindow({ counts }: { counts: Record<SymboWindow, SymboCallRow[]> }) {
  const [windowId, setWindowId] = useState<SymboWindow>("week");
  const rows = counts[windowId];
  return (
    <div className="mt-4">
      <SlideToggle label="Call window" value={windowId} options={OPTIONS} onChange={setWindowId} />
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No Symbo call events in this window yet.</p>
      ) : (
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.12em] text-muted">
            <tr>
              <th className="py-2 font-medium">Rep</th>
              <th className="py-2 text-center font-medium">Calls</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.userId} className="border-t border-line">
                <td className="py-2 text-heading">{row.label}</td>
                <td className="py-2 text-center tabular-nums text-heading">{row.calls}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
