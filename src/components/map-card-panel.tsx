"use client";

import type { MouseEvent, ReactNode } from "react";

/**
 * A map's info card in a fixed panel, so showing it never pans or zooms the map. From the sm breakpoint up it sits
 * inside the map's top-left corner, right of the zoom and reset buttons; on a map too narrow to fit it beside the
 * Satellite/Map toggle it starts below the toggle. On a phone it sits under the map. Place it next to the map's
 * section, inside a `relative @container` wrapper. Long cards scroll inside it.
 */
export function MapCardPanel({
  label,
  onClose,
  onPointerEnter,
  onPointerLeave,
  onClick,
  children,
}: {
  /** Names the card for screen readers, such as the partner's name. */
  label: string;
  onClose: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
      className="map-card-panel relative z-[1000] mt-3 max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-paper text-ink shadow-[0_8px_24px_rgba(15,23,42,0.16)] sm:absolute sm:left-14 sm:top-14 sm:mt-0 sm:max-h-[calc(100%-4.25rem)] sm:max-w-[calc(100%-4.25rem)] sm:@min-[34rem]:top-3 sm:@min-[34rem]:max-h-[calc(100%-1.5rem)]"
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        aria-label="Close card"
        className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-lg text-lg leading-none text-muted hover:bg-cream hover:text-heading"
      >
        ×
      </button>
      {children}
    </div>
  );
}
