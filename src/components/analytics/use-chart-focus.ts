"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ChartFocusMode = "pointer" | "keyboard" | "touch" | null;

export function useChartFocus(bucketCount: number, options?: { loop?: boolean }) {
  const loop = options?.loop ?? true;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [mode, setMode] = useState<ChartFocusMode>(null);
  const [clientPoint, setClientPoint] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const clear = useCallback(() => {
    setActiveIndex(null);
    setMode(null);
    setClientPoint(null);
  }, []);

  const focusBucket = useCallback((index: number, focusMode: ChartFocusMode, point?: { x: number; y: number }) => {
    if (index < 0 || index >= bucketCount) return;
    setActiveIndex(index);
    setMode(focusMode);
    if (point) setClientPoint(point);
  }, [bucketCount]);

  const onPointerMove = useCallback(
    (index: number, event: React.PointerEvent) => {
      focusBucket(index, "pointer", { x: event.clientX, y: event.clientY });
    },
    [focusBucket],
  );

  const onTouchTap = useCallback(
    (index: number, event: React.TouchEvent | React.MouseEvent) => {
      let x = 0;
      let y = 0;
      if ("touches" in event && event.touches[0]) {
        x = event.touches[0].clientX;
        y = event.touches[0].clientY;
      } else if ("clientX" in event) {
        x = event.clientX;
        y = event.clientY;
      }
      if (activeIndex === index && mode === "touch") clear();
      else focusBucket(index, "touch", { x, y });
    },
    [activeIndex, clear, focusBucket, mode],
  );

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (bucketCount === 0) return;
      if (event.key === "Escape") {
        clear();
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const start = activeIndex ?? (event.key === "ArrowRight" ? -1 : bucketCount);
      let next = event.key === "ArrowRight" ? start + 1 : start - 1;
      if (loop) {
        if (next >= bucketCount) next = 0;
        if (next < 0) next = bucketCount - 1;
      } else {
        next = Math.min(Math.max(0, next), bucketCount - 1);
      }
      focusBucket(next, "keyboard");
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        setClientPoint({ x: rect.left + rect.width / 2, y: rect.top + 24 });
      }
    },
    [activeIndex, bucketCount, clear, focusBucket, loop],
  );

  useEffect(() => {
    if (mode !== "keyboard") return;
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setClientPoint({ x: rect.left + rect.width / 2, y: rect.top + 24 });
  }, [activeIndex, mode]);

  return {
    containerRef,
    activeIndex,
    setActiveIndex,
    mode,
    clientPoint,
    clear,
    focusBucket,
    onPointerMove,
    onTouchTap,
    onKeyDown,
    onContainerLeave: clear,
  };
}