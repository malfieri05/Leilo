"use client";

import { useCallback, useId, useRef, useState } from "react";
import { FloatingTip, useTipDismiss, type TipPlacement } from "@/components/floating-tip";

export function InfoTip({
  text,
  title,
  ariaLabel = "More information",
  onDark = false,
  placement = "below",
}: {
  text: string;
  title?: string;
  ariaLabel?: string;
  onDark?: boolean;
  placement?: TipPlacement;
}) {
  const tipId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);
  const close = useCallback(() => setOpen(false), []);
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
        onMouseLeave={close}
        onFocus={show}
        onBlur={close}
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
        <FloatingTip id={tipId} anchorRef={buttonRef} placement={placement} className="w-[17rem] px-3.5 py-3 text-xs leading-relaxed text-ink">
          {title ? <span className="mb-1 block font-display text-xs font-semibold text-heading">{title}</span> : null}
          {asSentenceCase(text)}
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
