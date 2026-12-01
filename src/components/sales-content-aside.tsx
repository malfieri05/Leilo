"use client";

import type { ReactNode } from "react";
import { resolveSalesContentBorder, useSalesContentChrome } from "@/components/sales-channel-context";

export function SalesContentAside({ children, className = "" }: { children: ReactNode; className?: string }) {
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/80");
  return (
    <aside
      className={`sales-channel-bordered rounded-xl bg-cream/40 px-4 py-3 text-sm leading-relaxed text-muted ${borderClass} ${className}`}
    >
      {children}
    </aside>
  );
}