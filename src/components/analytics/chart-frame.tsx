"use client";

import { forwardRef, type ReactNode } from "react";

/**
 * Bordered chart well — typically inside an existing `Panel`.
 * Use `data-loading` for skeleton swaps; avoid ark-surface hover lift on this wrapper.
 */
export const ChartFrame = forwardRef<
  HTMLDivElement,
  {
    children: ReactNode;
    isLoading?: boolean;
    className?: string;
    onMouseLeave?: () => void;
  } & Omit<React.HTMLAttributes<HTMLDivElement>, "children">
>(function ChartFrame({ children, isLoading = false, className = "", onMouseLeave, ...rest }, ref) {
  return (
    <div
      ref={ref}
      className={`chart-well relative rounded-xl border border-line/85 px-2 pb-1 pt-4 outline-none motion-reduce:transition-none focus-visible:border-sky/50 sm:px-4 ${className}`.trim()}
      data-loading={isLoading ? "true" : undefined}
      onMouseLeave={onMouseLeave}
      {...rest}
    >
      {children}
    </div>
  );
});