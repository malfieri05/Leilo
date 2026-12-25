import type { NavIconId } from "@/components/nav-icon";

export type NavItem = {
  href: string;
  label: string;
  hint: string;
  icon: NavIconId;
  /** Left out of the menu for everyone else. The page checks for itself. */
  adminOnly?: boolean;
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

/** A sidebar dropdown other than Sales Overview. */
export type NavGroup = {
  /** Key for the remembered open or closed state. */
  id: string;
  label: string;
  icon: NavIconId;
  items: NavItem[];
};

/** One row of the sidebar, top to bottom. "sales" is the Sales Overview dropdown above. */
export type NavEntry = { kind: "link"; item: NavItem } | { kind: "group"; group: NavGroup } | { kind: "sales" };

export const myAccountsNav: NavItem = {
  href: "/my-accounts",
  label: "My Accounts",
  hint: "A rep's own book of business",
  icon: "rep",
};

export const accountsNavGroup: NavGroup = {
  id: "accounts",
  label: "Accounts",
  icon: "accounts",
  items: [
    { href: "/accounts", label: "All Accounts", hint: "Every account and location that has ordered", icon: "accounts" },
    { href: "/chain-accounts", label: "Chain Accounts", hint: "HubSpot parent companies and locations", icon: "sales" },
    { href: "/reorder-radar", label: "Reorder Radar", hint: "Locations late for their usual reorder", icon: "reorder" },
    { href: "/new-customers", label: "New Customers", hint: "First orders and first orders in a new channel", icon: "new-customer" },
    { href: "/pod-gaps", label: "POD Gaps", hint: "Flavors and products a location could add", icon: "pod-gaps" },
    { href: "/retailer-map", label: "Retailer Map", hint: "Ordering locations and recent orders", icon: "retailer-map" },
  ],
};

export const distributionNavGroup: NavGroup = {
  id: "distribution",
  label: "Distribution",
  icon: "distributors",
  items: [
    { href: "/distributors", label: "Distributors", hint: "DSD partners, KEHE, and UNFI", icon: "distributors" },
    { href: "/stock-status", label: "Stock Status / Fill Rates", hint: "KEHE fill rate and DC stock", icon: "sales" },
    { href: "/dsd-map", label: "DSD Map", hint: "DSD partners and territories", icon: "map" },
  ],
};

export const leadGenNav: NavItem = { href: "/lead-gen", label: "Lead Gen", hint: "Prospects and outreach", icon: "leads" };

export const resourcesNavGroup: NavGroup = {
  id: "resources",
  label: "Resources",
  icon: "business-structure",
  items: [
    { href: "/greenspoon", label: "Greenspoon", hint: "Broker reports and files", icon: "greenspoon" },
    { href: "/reference/ark-brain", label: "ARK Brain", hint: "What ARK Brain is, and the link to it", icon: "ark-brain" },
    { href: "/skus", label: "SKU Info", hint: "Packs, cases, prices", icon: "skus" },
    { href: "/spins", label: "SPINS", hint: "SPINS scan dollars and competitors", icon: "spins" },
    { href: "/promo-calendar", label: "Promo Calendar", hint: "Promo calendar and forms", icon: "promos" },
    { href: "/brand", label: "Sales Assets", hint: "Logos and sell sheets", icon: "brand" },
    { href: "/order-tracking", label: "Order Tracking", hint: "Shipments and samples", icon: "tracking" },
    { href: "/customer-service", label: "Customer Service", hint: "HubSpot DTC and B2B tickets", icon: "customer-service" },
  ],
};

export const financeNav: NavItem = { href: "/finance", label: "Finance", hint: "Grocery ROI and accounting", icon: "finance" };

export const financeNavGroup: NavGroup = {
  id: "finance",
  label: "Finance",
  icon: "finance",
  items: [financeNav, { href: "/goals", label: "Goals", hint: "2027 goals", icon: "goals" }],
};

export const adminNavGroup: NavGroup = {
  id: "admin",
  label: "Admin",
  icon: "sources",
  items: [
    { href: "/admin/users", label: "Users", hint: "Admins: who can sign in", icon: "users", adminOnly: true },
    { href: "/admin/product-fit", label: "Product Fit", hint: "Admins: which product types POD Gaps flags", icon: "product-fit", adminOnly: true },
    { href: "/sources", label: "Data Sources", hint: "Connections and syncs", icon: "sources" },
    { href: "/locator", label: "Store List", hint: "Leilo locations sheet", icon: "locator" },
    { href: "/admin/needs-attention", label: "Needs Attention", hint: "Admin: everything the app flags", icon: "sources" },
    { href: "/admin/data-issues", label: "Data Issues", hint: "Admin: HubSpot and order checks", icon: "sources" },
  ],
};

/** The sidebar, in order. */
export const sidebarNav: NavEntry[] = [
  { kind: "link", item: myAccountsNav },
  { kind: "sales" },
  { kind: "group", group: accountsNavGroup },
  { kind: "group", group: distributionNavGroup },
  { kind: "link", item: leadGenNav },
  { kind: "group", group: resourcesNavGroup },
  { kind: "group", group: financeNavGroup },
  { kind: "group", group: adminNavGroup },
];

/** The sidebar as this person sees it. */
export function sidebarFor(admin: boolean): NavEntry[] {
  if (admin) return sidebarNav;
  return sidebarNav.map((entry) =>
    entry.kind === "group" ? { ...entry, group: { ...entry.group, items: entry.group.items.filter((item) => !item.adminOnly) } } : entry,
  );
}

/** Every page the sidebar links to, in sidebar order. */
export function allNavItems(): NavItem[] {
  return sidebarNav.flatMap((entry) =>
    entry.kind === "link"
      ? [entry.item]
      : entry.kind === "sales"
        ? [salesNavGroup, ...salesNavGroup.children]
        : entry.group.items,
  );
}

/**
 * Pages that moved to a new URL. The old URL redirects to the new one with its query string
 * (see next.config.ts), so saved links, search results and old in-app links keep working.
 */
export const renamedRoutes: { from: string; to: string }[] = [
  { from: "/fill-inventory", to: "/stock-status" },
  { from: "/sales/fill-inventory", to: "/stock-status" },
  { from: "/leads", to: "/lead-gen" },
  { from: "/promos", to: "/promo-calendar" },
  { from: "/tracking", to: "/order-tracking" },
];

/**
 * Where the old Map page (/map) sends a visitor: `view=retail` to the Retailer Map, `view=dsd` or no view to the
 * DSD Map. The other parameters come along; `view` is dropped because each map now has its own page.
 */
export function oldMapHref(search: string) {
  const params = new URLSearchParams(search);
  const page = params.get("view")?.startsWith("retail") ? "/retailer-map" : "/dsd-map";
  params.delete("view");
  const rest = params.toString();
  return rest ? `${page}?${rest}` : page;
}

const allNav = allNavItems();

export function navIconForPath(pathname: string): NavIconId | null {
  // A location page sits under the All Accounts entry in the sidebar.
  if (pathname === "/locations" || pathname.startsWith("/locations/")) return "accounts";
  const match = [...allNav]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return match?.icon ?? null;
}
