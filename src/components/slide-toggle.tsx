"use client";

/**
 * ARK standard segmented control — use this for all multi-option toggles (see docs/ark-ui.md).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export function SlideToggle<T extends string>({
  label,
  value,
  options,
  onChange,
  onIntent,
  size = "default",
  className = "",
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
  onIntent?: (id: T) => void;
  size?: "default" | "comfortable" | "compact" | "large" | "raised";
  /** Kept so existing callers still compile. The Leilo brand look has one active color, so these are ignored. */
  selectedTextClass?: string;
  selectedTextById?: Partial<Record<T, string>>;
  thumbRingClass?: string;
  className?: string;
}) {
  const compact = size === "compact";
  const large = size === "large";
  const raised = size === "raised";
  const comfortable = size === "comfortable";
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ left: 0, width: 0, ready: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const active = track?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!track || !active) return;
    setThumb({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, options, value]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={label}
      className={`ark-tabs relative inline-flex max-w-full items-center gap-2 ${className}`}
    >
      <span
        aria-hidden
        className={`ark-tabs-thumb seg-thumb absolute top-0 bottom-0 rounded-full ${
          thumb.ready ? "transition-[left,width] duration-[220ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none" : ""
        }`}
        style={{ left: thumb.left, width: thumb.width, opacity: thumb.ready ? 1 : 0 }}
      />
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.id)}
            onMouseEnter={() => onIntent?.(option.id)}
            onFocus={() => onIntent?.(option.id)}
            title={option.label}
            className={`seg-pill relative z-10 inline-flex items-center justify-center whitespace-nowrap rounded-full border font-semibold uppercase tracking-[0.14em] transition-colors duration-[220ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none ${
              compact
                ? "min-h-7 px-3 text-[10px]"
                : large
                  ? "min-h-10 px-5 text-xs"
                  : raised || comfortable
                    ? "min-h-9 px-4 text-xs"
                    : "min-h-8 px-3.5 text-[11px]"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
