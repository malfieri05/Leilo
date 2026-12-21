import type { NavIconId } from "@/components/nav-icon";

export type NavItem = {
  href: string;
  label: string;
  hint: string;
  icon: NavIconId;
};

export const salesNavGroup: NavItem & { children: NavItem[] } = {
  href: "/sales",
  label: "Sales Overview",
  hint: "All methods",
  icon: "sales",
  children: [
    { href: "/sales/direct", label: "Direct", hint: "Retailers on leilosupply", icon: "sales" },
    { href: "/sales/dsd", label: "DSD", hint: "Partner sales through", icon: "sales" },
    { href: "/sales/kehe", label: "KEHE", hint: "Sales through to retailers", icon: "sales" },
    { href: "/sales/unfi", label: "UNFI", hint: "Sales through to retailers", icon: "sales" },
  ],
};

export const primaryNav: NavItem[] = [
  {
    href: "/accounts",
    label: "Accounts",
    hint: "Every account and location that has ordered",
    icon: "accounts",
  },
  {
    href: "/reorder-radar",
    label: "Reorder Radar",
    hint: "Locations late for their usual reorder",
    icon: "reorder",
  },
  {
    href: "/my-accounts",
    label: "My Accounts",
    hint: "A rep's own book of business",
    icon: "rep",
  },
  {
    href: "/distributors",
    label: "Distributors",
    hint: "DSD partners, KEHE, and UNFI",
    icon: "distributors",
  },
  {
    href: "/fill-inventory",
    label: "Fill Rate",
    hint: "KEHE fill rate and DC stock",
    icon: "sales",
  },
  {
    href: "/chain-accounts",
    label: "Chain Accounts",
    hint: "HubSpot parent companies and locations",
    icon: "sales",
  },
  { href: "/spins", label: "Competition", hint: "SPINS scan dollars and competitors", icon: "spins" },
  { href: "/tracking", label: "Tracking", hint: "Shipments and samples", icon: "tracking" },
  { href: "/customer-service", label: "Customer service", hint: "HubSpot DTC and B2B tickets", icon: "customer-service" },
  { href: "/leads", label: "New Business", hint: "Prospects and outreach", icon: "leads" },
  { href: "/promos", label: "Marketing", hint: "Promo calendar and forms", icon: "promos" },
  { href: "/finance", label: "Finance", hint: "Grocery ROI and accounting", icon: "finance" },
  { href: "/map", label: "Map", hint: "Doors and coverage", icon: "map" },
  { href: "/brand", label: "Sales Assets", hint: "Logos and sell sheets", icon: "brand" },
];

export const workspaceNav: NavItem[] = [
  { href: "/sources", label: "Data Sources", hint: "Connections and syncs", icon: "sources" },
  { href: "/reference/ark-brain", label: "ARK Brain", hint: "Live company knowledge doc", icon: "ark-brain" },
  { href: "/locator", label: "Store list", hint: "Leilo locations sheet", icon: "locator" },
  { href: "/skus", label: "SKU info", hint: "Packs, cases, prices", icon: "skus" },
  { href: "/admin/needs-attention", label: "Needs attention", hint: "Admin: everything the app flags", icon: "sources" },
  { href: "/admin/data-issues", label: "Data issues", hint: "Admin: HubSpot and order checks", icon: "sources" },
];

const allNav = [salesNavGroup, ...salesNavGroup.children, ...primaryNav, ...workspaceNav];

export function navIconForPath(pathname: string): NavIconId | null {
  // A location page sits under the Accounts entry in the sidebar.
  if (pathname === "/locations" || pathname.startsWith("/locations/")) return "accounts";
  const match = [...allNav]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return match?.icon ?? null;
}
