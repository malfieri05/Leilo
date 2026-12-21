"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FloatingTip, useTipDismiss } from "@/components/floating-tip";

export function SourceInfoLink({ href, label }: { href: string; label: string }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useTipDismiss(open, close, buttonRef);

  const cancelHide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const show = useCallback(() => {
    cancelHide();
    setOpen(true);
  }, [cancelHide]);

  const scheduleHide = useCallback(() => {
    cancelHide();
    hideTimer.current = setTimeout(() => setOpen(false), 120);
  }, [cancelHide]);

  useEffect(() => () => cancelHide(), [cancelHide]);

  const tooltip = open ? (
    <FloatingTip
      id={tooltipId}
      anchorRef={buttonRef}
      onPointerEnter={show}
      onPointerLeave={scheduleHide}
      className="w-56 px-3 py-2 text-xs text-ink"
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-link underline-offset-2 hover:underline"
      >
        {label}
      </a>
    </FloatingTip>
  ) : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="ml-2 inline-flex h-[1.125rem] w-[1.125rem] cursor-help items-center justify-center rounded-full border border-line bg-paper align-middle text-[10px] font-semibold leading-none text-muted transition-colors hover:border-lagoon hover:text-ink"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onClick={show}
        onBlur={scheduleHide}
      >
        i
      </button>
      {tooltip}
    </>
  );
}