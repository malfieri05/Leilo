"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/** Gap kept between the tip and every edge of the screen. */
const EDGE = 12;

export type TipPlacement = "below" | "above" | "below-end";

/**
 * The panel of a tooltip, drawn on top of the page and kept inside the screen on every size. It is not in the page
 * flow, so it never widens the page or gets cut off by a card or table. Used by InfoTip and the other info buttons.
 */
export function FloatingTip({
  id,
  anchorRef,
  placement = "below",
  gap = 8,
  className = "",
  onPointerEnter,
  onPointerLeave,
  children,
}: {
  id: string;
  anchorRef: RefObject<HTMLElement | null>;
  /** Preferred side. The tip flips when that side has no room. */
  placement?: TipPlacement;
  gap?: number;
  /** Width and padding. */
  className?: string;
  /** Set both when the tip holds a link, so the pointer can move into it. */
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  children: ReactNode;
}) {
  const tipRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const tip = tipRef.current;
      if (!anchor || !tip) return;
      const { offsetWidth: width, offsetHeight: height } = tip;
      const screenWidth = document.documentElement.clientWidth;
      const screenHeight = window.innerHeight;
      const wantedLeft =
        placement === "above"
          ? anchor.left + anchor.width / 2 - width / 2
          : placement === "below-end"
            ? anchor.right - width
            : anchor.left;
      const above = anchor.top - gap - height;
      const below = anchor.bottom + gap;
      const fitsAbove = above >= EDGE;
      const fitsBelow = below + height <= screenHeight - EDGE;
      const wantedTop = placement === "above" ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
      setSpot({
        left: Math.max(EDGE, Math.min(wantedLeft, screenWidth - width - EDGE)),
        top: Math.max(EDGE, Math.min(wantedTop, screenHeight - height - EDGE)),
      });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchorRef, gap, placement]);

  return createPortal(
    <div
      ref={tipRef}
      id={id}
      role="tooltip"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`menu-surface fixed z-[10060] max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-1.5rem)] overflow-y-auto text-left font-normal normal-case tracking-normal ${
        onPointerEnter ? "" : "pointer-events-none"
      } ${className}`}
      style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, visibility: "hidden" }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Closes an open tip on Escape or on a press anywhere else, which is how a phone closes it. */
export function useTipDismiss(open: boolean, close: () => void, anchorRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!anchorRef.current?.contains(target) && !target.closest("[role=tooltip]")) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open, close, anchorRef]);
}
