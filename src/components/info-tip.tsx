"use client";

import { useId } from "react";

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
  placement?: "below" | "above" | "below-end";
}) {
  const tipId = useId();
  const triggerClass = onDark
    ? "text-on-chrome/70 hover:text-sky focus-visible:text-sky"
    : "text-muted hover:text-heading focus-visible:text-heading";
  const panelPos =
    placement === "above"
      ? "bottom-[calc(100%+0.55rem)] left-1/2 -translate-x-1/2"
      : placement === "below-end"
        ? "top-[calc(100%+0.4rem)] right-0"
        : "top-[calc(100%+0.4rem)] left-0";
  return (
    <span className="group/tip relative z-20 inline-flex shrink-0">
      <button
        type="button"
        aria-describedby={tipId}
        aria-label={ariaLabel}
        className={`flex h-[18px] w-[18px] items-center justify-center rounded-full transition-colors ${triggerClass}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="10" r="7.25" />
          <path d="M10 9v4.5" />
          <path d="M10 6.6v.01" />
        </svg>
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`pointer-events-none invisible absolute ${panelPos} z-50 menu-surface w-[min(14rem,calc(100vw-2.5rem))] px-3 py-2.5 text-left text-xs leading-snug font-normal normal-case tracking-normal text-muted opacity-0 transition duration-150 ease-out group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100`}
      >
        {title ? (
          <span className="mb-1 block font-display text-xs font-semibold normal-case tracking-normal text-heading">
            {title}
          </span>
        ) : null}
        <span className="normal-case tracking-normal">{asSentenceCase(text)}</span>
      </span>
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
