import type { ReactNode } from "react";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.45,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export type NavIconId =
  | "sales"
  | "spins"
  | "tracking"
  | "customer-service"
  | "leads"
  | "brand"
  | "promos"
  | "finance"
  | "goals"
  | "map"
  | "retailer-map"
  | "sources"
  | "business-structure"
  | "ark-brain"
  | "greenspoon"
  | "locator"
  | "skus"
  | "accounts"
  | "distributors"
  | "reorder"
  | "new-customer"
  | "pod-gaps"
  | "product-fit"
  | "rep"
  | "users";

export function NavIcon({ id, className = "h-[18px] w-[18px]" }: { id: NavIconId; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`shrink-0 ${className}`}>
      {glyph[id]}
    </svg>
  );
}

const glyph: Record<NavIconId, ReactNode> = {
  greenspoon: (
    <>
      <ellipse {...stroke} cx="10" cy="6.25" rx="2.9" ry="3.75" />
      <path {...stroke} d="M10 10v7" />
    </>
  ),
  sales: (
    <>
      <path {...stroke} d="M4 16V9.5M10 16V4M16 16v-6" />
    </>
  ),
  spins: (
    <>
      <path {...stroke} d="M7.25 3.75h5.5v4.75c0 2.15-1.25 3.75-2.75 3.75s-2.75-1.6-2.75-3.75V3.75z" />
      <path {...stroke} d="M5.5 4.75v1.65a1.35 1.35 0 0 0 1.35 1.35" />
      <path {...stroke} d="M14.5 4.75v1.65a1.35 1.35 0 0 1-1.35 1.35" />
      <path {...stroke} d="M10 12.25v2.5" />
      <path {...stroke} d="M8.25 14.75h3.5" />
      <path {...stroke} d="M7 16.75h6" />
    </>
  ),
  tracking: (
    <>
      <path {...stroke} d="M4 7h12v9H4z" />
      <path {...stroke} d="M7 7V5.5A2.5 2.5 0 0 1 13 5.5V7" />
      <path {...stroke} d="M10 10.5v3" />
    </>
  ),
  "customer-service": (
    <>
      <path {...stroke} d="M4 10a6 6 0 1 1 12 0v4.5H4V10z" />
      <path {...stroke} d="M7.5 16.5h5" />
      <path {...stroke} d="M8.25 10h.01M11.75 10h.01" />
    </>
  ),
  leads: (
    <>
      <path {...stroke} d="M6.5 8.5V6.5A3.5 3.5 0 0 1 13.5 6.5v2" />
      <path {...stroke} d="M4.5 8.5h11v8h-11z" />
      <path {...stroke} d="M10 12.5v3M8.25 14h3.5" />
    </>
  ),
  brand: (
    <>
      <rect {...stroke} x="4" y="5" width="12" height="10" rx="1.5" />
      <path {...stroke} d="M7.5 9.5h5M7.5 12h3.25" />
      <circle {...stroke} cx="13.25" cy="8.25" r="1.1" />
    </>
  ),
  promos: (
    <>
      <path {...stroke} d="M4 12V5.5h7L16 10.5v6.5H9.5" />
      <path {...stroke} d="M11 5.5v5h5" />
      <path {...stroke} d="M7 14.5h2.5" />
    </>
  ),
  finance: (
    <>
      <rect {...stroke} x="4" y="3.5" width="12" height="13" rx="1.5" />
      <path {...stroke} d="M7 7h6M7 10h6M7 13h4" />
      <path {...stroke} d="M13.5 12.5v2.5" />
    </>
  ),
  "product-fit": (
    <>
      <rect {...stroke} x="3.5" y="3.5" width="5" height="5" rx="1" />
      <rect {...stroke} x="11.5" y="3.5" width="5" height="5" rx="1" />
      <rect {...stroke} x="3.5" y="11.5" width="5" height="5" rx="1" />
      <path {...stroke} d="M11.75 14.25l1.75 1.75 3-3.5" />
    </>
  ),
  goals: (
    <>
      <circle {...stroke} cx="10" cy="10" r="6.25" />
      <circle {...stroke} cx="10" cy="10" r="3.25" />
      <circle {...stroke} cx="10" cy="10" r="0.75" />
    </>
  ),
  map: (
    <>
      <path {...stroke} d="M4 5.5l4-1.5 4 1.5 4-1.5v11l-4 1.5-4-1.5-4 1.5z" />
      <path {...stroke} d="M8 4v11M12 5.5v11" />
      <circle {...stroke} cx="10" cy="9" r="1.25" />
    </>
  ),
  "retailer-map": (
    <>
      <path {...stroke} d="M10 16.75c3.1-3.3 4.75-5.95 4.75-8.25a4.75 4.75 0 0 0-9.5 0c0 2.3 1.65 4.95 4.75 8.25z" />
      <circle {...stroke} cx="10" cy="8.5" r="1.75" />
    </>
  ),
  sources: (
    <>
      <ellipse {...stroke} cx="10" cy="5.5" rx="5.5" ry="2" />
      <path {...stroke} d="M4.5 5.5v4c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2v-4" />
      <path {...stroke} d="M4.5 9.5v4c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2v-4" />
    </>
  ),
  "business-structure": (
    <>
      <circle {...stroke} cx="10" cy="4.5" r="1.75" />
      <circle {...stroke} cx="5" cy="15" r="1.75" />
      <circle {...stroke} cx="15" cy="15" r="1.75" />
      <path {...stroke} d="M9.2 6.1 5.8 13.3M10.8 6.1l3.4 7.2" />
    </>
  ),
  "ark-brain": (
    <>
      <path {...stroke} d="M5 4.5h10v11H5z" />
      <path {...stroke} d="M8 8h4M8 11h4M8 14h2.5" />
    </>
  ),
  locator: (
    <>
      <path {...stroke} d="M5.5 5.5h9v11h-9z" />
      <path {...stroke} d="M8 8.5h4M8 11.5h4M8 14.5h2.5" />
      <path {...stroke} d="M14.5 4.5v2M14.5 8.5v2" />
    </>
  ),
  accounts: (
    <>
      <circle {...stroke} cx="7.5" cy="7" r="2.25" />
      <path {...stroke} d="M3.5 15.5c0-2.2 1.8-3.75 4-3.75s4 1.55 4 3.75" />
      <circle {...stroke} cx="13.75" cy="8" r="1.75" />
      <path {...stroke} d="M13 11.9c1.9.1 3.5 1.4 3.5 3.6" />
    </>
  ),
  reorder: (
    <>
      <path {...stroke} d="M16 10a6 6 0 1 1-1.9-4.4" />
      <path {...stroke} d="M16 3.5v3.25h-3.25" />
      <path {...stroke} d="M10 7v3.25l2.25 1.5" />
    </>
  ),
  "new-customer": (
    <>
      <circle {...stroke} cx="8" cy="7" r="3" />
      <path {...stroke} d="M2.75 16.5c.6-2.9 2.75-4.5 5.25-4.5s4.65 1.6 5.25 4.5" />
      <path {...stroke} d="M15.5 6.5v5M13 9h5" />
    </>
  ),
  "pod-gaps": (
    <>
      <rect {...stroke} x="3.5" y="3.5" width="5.5" height="5.5" rx="1" />
      <rect {...stroke} x="11" y="3.5" width="5.5" height="5.5" rx="1" />
      <rect {...stroke} x="3.5" y="11" width="5.5" height="5.5" rx="1" />
      <rect {...stroke} x="11" y="11" width="5.5" height="5.5" rx="1" strokeDasharray="1.6 1.6" />
    </>
  ),
  users: (
    <>
      <circle {...stroke} cx="8" cy="7" r="2.75" />
      <path {...stroke} d="M3 16c.5-2.8 2.5-4.25 5-4.25 1 0 1.9.2 2.7.65" />
      <path {...stroke} d="M11.75 15l1.75 1.75 3.25-3.5" />
    </>
  ),
  rep: (
    <>
      <circle {...stroke} cx="10" cy="6.75" r="2.75" />
      <path {...stroke} d="M4.5 16c.6-3 2.7-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
    </>
  ),
  distributors: (
    <>
      <path {...stroke} d="M3 6.5h8.5v7H3z" />
      <path {...stroke} d="M11.5 9h3l2.5 2.25v2.25h-5.5" />
      <circle {...stroke} cx="6.25" cy="14.5" r="1.4" />
      <circle {...stroke} cx="13.75" cy="14.5" r="1.4" />
    </>
  ),
  skus: (
    <>
      <path {...stroke} d="M4 6.5h1.2M4 10h1.2M4 13.5h1.2M7 6.5h.8M7 10h1.6M7 13.5h.8" />
      <path {...stroke} d="M10.5 6.5h2M10.5 10h1.2M10.5 13.5h2" />
      <path {...stroke} d="M15 6.5h1.2M15 10h1.2M15 13.5h1.2" />
      <path {...stroke} d="M4 4.5h12v11H4z" />
    </>
  ),
};