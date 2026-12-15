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
    href: "/fill-inventory",
    label: "Fill Rate",
    hint: "KEHE fill rate and DC stock",
    icon: "fill",
  },
  {
    href: "/chain-accounts",
    label: "Chain Accounts",
    hint: "HubSpot parent companies and locations",
    icon: "chain",
  },
  { href: "/map", label: "Map", hint: "Doors and coverage", icon: "map" },
  { href: "/brand", label: "Sales Assets", hint: "Logos and sell sheets", icon: "brand" },
];

/** Unfinished for V.1. Shown in local dev; hidden in production unless NEXT_PUBLIC_WIP_NAV=1. */
export const wipNav: NavItem[] = [
  { href: "/spins", label: "Competition", hint: "SPINS scan dollars and competitors", icon: "spins" },
  { href: "/tracking", label: "Tracking", hint: "Shipments and samples", icon: "tracking" },
  { href: "/customer-service", label: "Customer service", hint: "HubSpot DTC and B2B tickets", icon: "customer-service" },
  { href: "/leads", label: "New Business", hint: "Prospects and outreach", icon: "leads" },
  { href: "/promos", label: "Marketing", hint: "Promo calendar and forms", icon: "promos" },
  { href: "/finance", label: "Finance", hint: "Grocery ROI and accounting", icon: "finance" },
];

export function showWipNav() {
  return process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_WIP_NAV === "1";
}

/** Live V.1 tabs. Unfinished tabs stay in `wipNav` and render in their own folder when `showWipNav()` is on. */
export function visiblePrimaryNav(): NavItem[] {
  return primaryNav;
}

export function isWipNavPath(pathname: string) {
  return wipNav.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}

export const workspaceNav: NavItem[] = [
  { href: "/sources", label: "Data Sources", hint: "Connections and syncs", icon: "sources" },
  { href: "/locator", label: "Store list", hint: "Leilo locations sheet", icon: "locator" },
  { href: "/skus", label: "SKU info", hint: "Packs, cases, prices", icon: "skus" },
];

/** Kept in the repo, off the sidebar and blocked at the proxy in every environment. */
export const hiddenNav: NavItem[] = [
  { href: "/reference/ark-brain", label: "ARK Brain", hint: "Live company knowledge doc", icon: "ark-brain" },
];

export function isHiddenNavPath(pathname: string) {
  return hiddenNav.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}

/** Shown in the sidebar only when the signed-in user is the Neon Auth admin. */
export const usersNav: NavItem = {
  href: "/users",
  label: "Users",
  hint: "Invite and revoke access",
  icon: "users",
};

export const adminNav: NavItem[] = workspaceNav.flatMap((item) =>
  item.href === "/sources" ? [item, usersNav] : [item],
);

const allNav = [salesNavGroup, ...salesNavGroup.children, ...primaryNav, ...wipNav, ...adminNav, ...hiddenNav];

export function isAdminNavPath(pathname: string) {
  return adminNav.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}

export function navIconForPath(pathname: string): NavIconId | null {
  const match = [...allNav]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return match?.icon ?? null;
}
