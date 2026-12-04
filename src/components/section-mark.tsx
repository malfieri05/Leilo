import type { ReactNode } from "react";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.45,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export type SectionMarkId =
  | "trends"
  | "sales-to"
  | "sales-through"
  | "accounts"
  | "tiers"
  | "top-accounts"
  | "industry"
  | "mix"
  | "distributors"
  | "intake"
  | "scan-dollars"
  | "coverage"
  | "comparison"
  | "rows";

const glyph: Record<SectionMarkId, ReactNode> = {
  trends: (
    <>
      <path {...stroke} d="M3.75 14.25 8 10l2.6 2.15L16.25 6" />
      <path {...stroke} d="M12.25 6H16.25V9.75" />
    </>
  ),
  "sales-to": (
    <>
      <path {...stroke} d="M3.75 10h12.5" />
      <path {...stroke} d="M11.75 5.75 16.25 10l-4.5 4.25" />
    </>
  ),
  "sales-through": (
    <>
      <path {...stroke} d="M3.5 6.75h8.75" />
      <path {...stroke} d="M9.25 4.25 12.75 6.75 9.25 9.25" />
      <path {...stroke} d="M16.5 13.25H7.75" />
      <path {...stroke} d="M10.75 10.75 7.25 13.25 10.75 15.75" />
    </>
  ),
  accounts: (
    <>
      <path {...stroke} d="M4.25 16.25V8.75L10 4.25l5.75 4.5v7.5" />
      <path {...stroke} d="M8.25 16.25v-3.75h3.5v3.75" />
      <path {...stroke} d="M8.15 10.15h.01M11.85 10.15h.01" />
    </>
  ),
  tiers: (
    <>
      <rect {...stroke} x="6.5" y="4" width="7" height="2.75" rx="0.7" />
      <rect {...stroke} x="5" y="8.6" width="10" height="2.75" rx="0.7" />
      <rect {...stroke} x="3.5" y="13.2" width="13" height="2.75" rx="0.7" />
    </>
  ),
  "top-accounts": (
    <>
      <path {...stroke} d="M3.5 16.25h13" />
      <path {...stroke} d="M6 16.25V12" />
      <path {...stroke} d="M10 16.25V8.25" />
      <path {...stroke} d="M14 16.25V4.75" />
    </>
  ),
  industry: (
    <>
      <path {...stroke} d="M3.75 5.25h7.1L16.4 10.8l-5.6 5.6-5.55-5.55V5.25z" />
      <circle {...stroke} cx="7.15" cy="8.35" r="0.9" />
    </>
  ),
  mix: (
    <>
      <circle {...stroke} cx="10" cy="10" r="5.75" />
      <path {...stroke} d="M10 10V4.25" />
      <path {...stroke} d="M10 10l4.55 3.5" />
    </>
  ),
  distributors: (
    <>
      <path {...stroke} d="M3.25 8.75 10 4.25l6.75 4.5" />
      <path {...stroke} d="M4.75 8.75V16.25h10.5V8.75" />
      <path {...stroke} d="M4.75 11.75h10.5" />
      <path {...stroke} d="M8.25 16.25v-3.25h3.5v3.25" />
    </>
  ),
  intake: (
    <>
      <path {...stroke} d="M10 3.25v7.25" />
      <path {...stroke} d="M6.75 7.75 10 11l3.25-3.25" />
      <path {...stroke} d="M4.25 14h11.5l-1.15 2.5H5.4z" />
    </>
  ),
  "scan-dollars": (
    <>
      <path {...stroke} d="M10 3.5v13" />
      <path
        {...stroke}
        d="M12.85 6.15c0-1.15-1.25-1.9-2.85-1.9S7.15 5 7.15 6.3c0 2.75 5.7 1.2 5.7 4.05 0 1.4-1.3 2.3-2.85 2.3s-2.85-.8-2.85-2"
      />
    </>
  ),
  coverage: (
    <>
      <rect {...stroke} x="3.75" y="3.75" width="5.15" height="5.15" rx="0.8" />
      <rect {...stroke} x="11.1" y="3.75" width="5.15" height="5.15" rx="0.8" />
      <rect {...stroke} x="3.75" y="11.1" width="5.15" height="5.15" rx="0.8" />
      <rect {...stroke} x="11.1" y="11.1" width="5.15" height="5.15" rx="0.8" />
    </>
  ),
  comparison: (
    <>
      <rect {...stroke} x="3.75" y="8.25" width="5" height="7.5" rx="0.8" />
      <rect {...stroke} x="11.25" y="4.25" width="5" height="11.5" rx="0.8" />
    </>
  ),
  rows: (
    <>
      <path {...stroke} d="M4 6.25h1.4M7.75 6.25H16" />
      <path {...stroke} d="M4 10h1.4M7.75 10H16" />
      <path {...stroke} d="M4 13.75h1.4M7.75 13.75H13.25" />
    </>
  ),
};

export function SectionMark({ id }: { id: SectionMarkId }) {
  return (
    <span
      className="section-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border"
      aria-hidden
    >
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0">
        {glyph[id]}
      </svg>
    </span>
  );
}
