"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FloatingTip, useTipDismiss, type TipPlacement } from "@/components/floating-tip";

export function InfoTip({
  text,
  title,
  ariaLabel = "More information",
  onDark = false,
  placement = "below",
  children,
}: {
  text: string;
  title?: string;
  ariaLabel?: string;
  onDark?: boolean;
  placement?: TipPlacement;
  /** More under the text. It may hold links, so the tip stays open while the pointer is over it. */
  children?: ReactNode;
}) {
  const tipId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  const inside = useRef(false);
  const rich = children != null;
  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };
  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    inside.current = false;
    setOpen(false);
  }, []);
  /** Gives the pointer time to cross the gap into a tip that holds links. */
  const leave = () => {
    if (!rich) return close();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(close, 200);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useTipDismiss(open, close, buttonRef);
  const triggerClass = onDark
    ? "text-on-chrome/70 hover:text-sky focus-visible:text-sky"
    : "text-muted hover:text-heading focus-visible:text-heading";
  return (
    <span className="relative z-20 inline-flex shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-describedby={open ? tipId : undefined}
        aria-label={ariaLabel}
        className={`flex h-[18px] w-[18px] items-center justify-center rounded-full transition-colors ${triggerClass}`}
        onMouseEnter={show}
        onMouseLeave={leave}
        onFocus={show}
        onBlur={() => {
          if (!inside.current) close();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          show();
        }}
        onKeyDown={(event) => {
          // Enter and Space belong to this button, not to a clickable card around it.
          if (event.key === "Enter" || event.key === " ") event.stopPropagation();
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="10" r="7.25" />
          <path d="M10 9v4.5" />
          <path d="M10 6.6v.01" />
        </svg>
      </button>
      {open ? (
        <FloatingTip id={tipId} anchorRef={buttonRef} placement={placement} className={`${rich ? "w-[21rem]" : "w-[17rem]"} px-3.5 py-3 text-xs leading-relaxed text-ink`}
          onPointerEnter={
            rich
              ? () => {
                  inside.current = true;
                  show();
                }
              : undefined
          }
          onPointerLeave={
            rich
              ? () => {
                  inside.current = false;
                  leave();
                }
              : undefined
          }
        >
          {title ? <span className="mb-1 block font-display text-xs font-semibold text-heading">{title}</span> : null}
          {asSentenceCase(text)}
          {rich ? <span className="mt-2 block border-t border-line pt-2 [&_a]:font-medium [&_a]:text-link [&_a]:underline">{children}</span> : null}
        </FloatingTip>
      ) : null}
    </span>
  );
}

/** Soften ALL-CAPS / shouty paste without forcing every word lowercase mid-sentence. */
function asSentenceCase(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return value;
  const letters = trimmed.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 8 && letters === letters.toUpperCase()) {
    const lower = trimmed.toLowerCase();
    return lower.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`);
  }
  return value;
}
