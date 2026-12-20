"use client";

import { useState } from "react";
import { KeheStockChart } from "@/components/kehe-stock-chart";
import { KeheStockGrid, KeheStockLegend } from "@/components/kehe-stock-grid";
import { KeheStockTiles } from "@/components/kehe-stock-tiles";
import { KeheStockWeeksChart } from "@/components/kehe-stock-weeks-chart";
import { SlideToggle } from "@/components/slide-toggle";
import type { KeheStockCell } from "@/lib/sources/kehe-overview";
import type { StockHistorySeries } from "@/lib/sources/kehe-stock-history";

type StockView = "chart" | "table" | "dc" | "sku" | "coverage";

export function KeheStockPanel({
  cells,
  history,
}: {
  cells: KeheStockCell[];
  history: StockHistorySeries[];
}) {
  const [view, setView] = useState<StockView>("coverage");
  const showFlagLegend = view === "chart" || view === "table";

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-full overflow-x-auto">
        <SlideToggle
          label="Stock view"
          value={view}
          options={[
            { id: "coverage", label: "DC Coverage Grid" },
            { id: "dc", label: "View by DC" },
            { id: "sku", label: "View by SKU" },
            { id: "chart", label: "Chart" },
            { id: "table", label: "Table" },
          ]}
          onChange={setView}
        />
      </div>
      {showFlagLegend ? <KeheStockLegend /> : null}
      {view === "chart" ? <KeheStockChart cells={cells} history={history} /> : null}
      {view === "table" ? (
        <>
          <p className="text-sm text-muted">
            Each cell shows weeks on hand, weeks on purchase order, and those two combined. Color uses that combined
            total. Missing SKU at a DC shows Inactive DC.
          </p>
          <KeheStockGrid cells={cells} />
        </>
      ) : null}
      {view === "dc" ? <KeheStockWeeksChart cells={cells} mode="dc" /> : null}
      {view === "sku" ? <KeheStockWeeksChart cells={cells} mode="sku" /> : null}
      {view === "coverage" ? <KeheStockTiles cells={cells} /> : null}
    </div>
  );
}
