"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const TOOLTIP_Z = 9999;

export function HubSpotSyncInfoTip() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    setMounted(true);
  }, []);

  const reposition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setCoords({
      top: rect.bottom + 8,
      left: Math.min(rect.left, window.innerWidth - 22 * 16 - 16),
    });
  }, []);

  const cancelHide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const show = useCallback(() => {
    cancelHide();
    reposition();
    setOpen(true);
  }, [cancelHide, reposition]);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimer.current = setTimeout(() => setOpen(false), 140);
  }, [cancelHide]);

  useEffect(() => {
    if (!open) return;
    const update = () => reposition();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, reposition]);

  useEffect(() => () => cancelHide(), [cancelHide]);

  const tooltip =
    mounted && open
      ? createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            onMouseEnter={show}
            onMouseLeave={scheduleHide}
            className="fixed w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[color-mix(in_srgb,var(--sky)_42%,var(--line))] bg-paper px-3.5 py-3 text-left text-sm leading-relaxed text-muted shadow-[0_16px_40px_rgba(15,23,42,0.12)]"
            style={{ top: coords.top, left: coords.left, zIndex: TOOLTIP_Z }}
          >
            <p className="mb-2 font-display text-sm font-semibold text-heading">How HubSpot sync works</p>
            <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
              <li>
                Each Sync runs up to about four minutes, saves a cursor in ARK, then continues automatically until
                the slice finishes or you leave the page.
              </li>
              <li>
                The first full cycle walks companies, orders (#B-, #K-, #DSD-, #U-, RepRally and Faire tags), UNFI
                Source Store rows, tickets, and contacts.
              </li>
              <li>
                Line items map to Master SKUs on each order pull. SKU mix, Faire orders, cancellations, and KEHE
                fill on already-synced orders need a full backfill (reset the HubSpot cursor) so those rows are
                rewritten.
              </li>
              <li>
                After backfill, later runs only pull HubSpot rows changed since the last watermark (with a small
                overlap). A daily Vercel cron does the same incremental pass.
              </li>
              <li>
                Direct, KEHE, DSD, and UNFI sales through in ARK all come from this connection. Other rows on this page
                are separate feeds.
              </li>
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded-full border border-sky bg-[color-mix(in_srgb,var(--sky)_12%,var(--paper))] text-[11px] font-semibold italic leading-none text-sky transition-colors hover:border-sky hover:bg-[color-mix(in_srgb,var(--sky)_20%,var(--paper))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky"
        aria-label="How HubSpot sync works"
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={scheduleHide}
      >
        i
      </button>
      {tooltip}
    </>
  );
}