import { channelDescriptions } from "@/lib/sales-channel";

export type PageMeta = {
  title: string;
  description: string;
  infoTitle?: string;
};

const pages: ({ href: string } & PageMeta)[] = [
  {
    href: "/sales",
    title: "Sales Overview",
    description: channelDescriptions.all,
  },
  {
    href: "/sales/direct",
    title: "Direct",
    description: channelDescriptions.direct,
  },
  {
    href: "/sales/dsd",
    title: "DSD",
    description: channelDescriptions.dsd,
  },
  {
    href: "/sales/kehe",
    title: "KEHE",
    description: channelDescriptions.kehe,
  },
  {
    href: "/sales/unfi",
    title: "UNFI",
    description: channelDescriptions.unfi,
  },
  {
    href: "/stock-status",
    title: "Stock Status / Fill Rates",
    description:
      "KEHE fill rate (latest week, last 13 weeks, YTD, all time), weekly fill, and DC stock status from the latest Stock Status report.",
  },
  {
    href: "/chain-accounts",
    title: "Chain Accounts",
    description:
      "HubSpot parent companies with total and YTD revenue, prior-90-day revenue, average monthly revenue (the average of the locations' run rates), customer type, child locations, prior-30-day KEHE fill rate, and YTD vs prior year.",
  },
  {
    href: "/lead-gen",
    title: "Lead Gen",
    description:
      "At Risk and Past company lists by KEHE, Direct, and DSD (full-width charts). Shipper and upsell use past-6-month SKUs against the 6 cans and 3 powders. HeyReach and Symbo sit at the bottom of the tab.",
  },
  {
    href: "/spins",
    title: "SPINS",
    infoTitle: "SPINS Data",
    description:
      "Category scan dollars from Brand Rank, Item Rank, and the Sprouts item matrix. Sync from the SPINS Data Google Drive folder on Sources, or upload extracts. 4-packs and items under $2,000 stay out of the view.",
  },
  {
    href: "/brand",
    title: "Sales Assets",
    description:
      "The files the sales team hands a buyer. This shelf is for assets, not orders. Each section opens the live Google Drive folder or file the marketing team maintains.",
  },
  {
    href: "/skus",
    title: "SKU Info",
    description:
      "The B2B master price list: pack counts, UPCs, and FOB, delivered, and DSD prices.",
  },
  {
    href: "/promo-calendar",
    title: "Promo Calendar",
    description:
      "Promotion calendar for KEHE, UNFI, DSD, and Direct in calendar, agenda, or matrix view. The legend, promotion forms, and sampling files sit at the top.",
  },
  {
    href: "/finance",
    title: "Finance",
    description:
      "Grocery ROI parameters workbook and placeholders for DSD promotion inputs, Glimpse billbacks, and QuickBooks. Retailer grocery spend calculator is planned.",
  },
  {
    href: "/goals",
    title: "Goals",
    description: "The 2027 goals against ARK's numbers: progress, growth on 2026 and pace, for the company and each territory.",
  },
  {
    href: "/order-tracking",
    title: "Order Tracking",
    description:
      "Sample, POS or merch, and B2B LTL tracking. Samples and LTL orders stay when the ship date is within the last two months. POS rows leave 21 days after delivery.",
  },
  {
    href: "/customer-service",
    title: "Customer Service",
    description:
      "HubSpot ticket boards for DTC Support and B2B Support — name, status, owner, priority, and description. Sync tickets from HubSpot on Data Sources.",
  },
  {
    href: "/locator",
    title: "Store List",
    description:
      "Master door list from the Leilo locations Google Sheet, with active-door counts and manual publish to the Find Us export tab.",
  },
  {
    href: "/reference/business-structure",
    title: "Leilo business structure",
    description:
      "Org, four ordering methods, and where data lives today. Source: docs/diagrams/leilo-business-structure.mmd (from ARK Brain).",
  },
  {
    href: "/greenspoon",
    title: "Greenspoon",
    description: "Links to the reports and shared files of Greenspoon Sales, Leilo's broker.",
  },
  {
    href: "/reference/ark-brain",
    title: "ARK Brain",
    description:
      "Leilo's central knowledge base: definitions, company info, HubSpot property definitions, rules and key links. It lives in a Google Doc.",
  },
  {
    href: "/sources",
    title: "Data Sources",
    description:
      "Each system, how it connects, and the last time a sync succeeded. Credentials are created in the vendor admin and kept in environment variables. Staff portal passwords are not used.",
  },
  {
    href: "/retailer-map",
    title: "Retailer Map",
    description:
      "Every HubSpot store whose company Type is a customer type (Key, Mature, New, At Risk or Past Customer), with or without a paid order, plus the stores of chains that supply their own stores (Self-Distribution in HubSpot), pinned at its address. Filter by order activity, customer type and industry type; the popup shows average monthly revenue and the last 12 months of paid orders.",
  },
  {
    href: "/dsd-map",
    title: "DSD Map",
    description: "DSD partners and the territory each one covers, from HubSpot Distributor Territory.",
  },
  {
    href: "/pipeline",
    title: "Pipeline",
    description: "Deal board for new retail doors, expansions, and distributor programs. Stages and values are mock.",
  },
  {
    href: "/accounts",
    title: "Accounts",
    description:
      "Every retail account and location that has ordered, with status, what they buy through, and revenue. An account is a chain or single store; a location is one store.",
  },
  {
    href: "/reorder-radar",
    title: "Reorder Radar",
    infoTitle: "How this is counted",
    description:
      "Locations late for their usual reorder, as of today. The typical gap is the middle number of days between a location's paid orders. A location is overdue once the days since its last order pass 1.5 times that gap. Locations with fewer than 3 orders are not scored. Orders on the same day count once, and credits are left out. Past customers (180 days or more without an order) are left out until you pick Past or All.",
  },
  {
    href: "/new-customers",
    title: "New Customers",
    infoTitle: "How this is counted",
    description:
      "Locations whose first-ever paid order, in any channel, falls in the window, and existing customers whose first paid order in a different channel falls in it. Direct orders are dated by fulfilled date, KEHE and DSD orders by created date. Orders of $0, such as samples, never count. Distributors and sub-distributors are left out. A location is on one list or the other, never both.",
  },
  {
    href: "/pod-gaps",
    title: "POD Gaps",
    infoTitle: "How this is counted",
    description:
      "Locations with something they could carry and do not: missing flavors (Active can and Kava powder flavors never bought, inside a product type the location buys), product opportunities (Can, Kava powder, Kava extract or Kava flakes never bought, where the type fits the store's Industry Type; admins set the fit on Admin > Product Fit) and lost PODs (bought before, not in the last 90 days). Paid retailer orders and line items mapped through the SKU crosswalk, the same as POD counts. Samples and retired SKUs never count. KEHE and DSD reports arrive days later than Direct orders, so a lost POD can be a distributor order not loaded yet. Past customers are left out until you pick All.",
  },
  {
    href: "/my-accounts",
    title: "My Accounts",
    infoTitle: "How this is counted",
    description:
      "One rep's book of business. Your sign-in email is matched to your HubSpot owner. Revenue, locations and PODs follow the owner of each location. Accounts follow the owner of the account. The reps and Unassigned add up to the total. Sales are paid retailer orders, direct or through a distributor.",
  },
  {
    href: "/admin/users",
    title: "Users",
    description:
      "Who can sign in, who is an admin, and whose accounts open on My Accounts. Admins only. Removing someone ends their access within a minute.",
  },
  {
    href: "/admin/product-fit",
    title: "Product Fit",
    description:
      "Which product types POD Gaps flags as product opportunities for each Industry Type: Always, Never, or Auto by how many peer stores carry it. Admins only. Changes save at once and reach POD Gaps after the next sync, or right away with Recalculate now.",
  },
  {
    href: "/admin/needs-attention",
    title: "Needs Attention",
    description:
      "Every check the app runs on HubSpot and order data: missing Industry Type, unclassified orders, mismatched account types, DSD gaps, sales follow-up, and geocoding. The app only reports these.",
  },
  {
    href: "/admin/data-issues",
    title: "Data Issues",
    description:
      "Records the app found inconsistent in HubSpot or in orders, grouped by the workflow or scheduled task expected to keep that field right. The app only reports these. Fix them in HubSpot.",
  },
  {
    href: "/accounts/enrichment",
    title: "Account enrichment",
    description:
      "Shopify billing accounts enriched with HubSpot Industry Type, Customer Type, and ordering method when company names match.",
  },
  {
    href: "/locations",
    title: "Location",
    description: "One store: its orders, SKUs, and the account it belongs to.",
  },
  {
    href: "/distributors",
    title: "Distributors",
    description:
      "DSD partners, KEHE, and UNFI from HubSpot, with sales to the distributor, sales through to retailers, and the accounts and locations they serve.",
  },
  {
    href: "/products",
    title: "Products",
    description: "SKU mix for canned kava tonics. Placeholder shares until we hook sell-through by flavor.",
  },
  {
    href: "/territories",
    title: "Territories",
    description: "Regional revenue, door count, and a coarse velocity flag. Door locations are on the Retailer Map.",
  },
  {
    href: "/team",
    title: "Team",
    description: "Coverage and quota snapshot for the sales org. Names and numbers are invented for layout.",
  },
];

export function pageMetaFor(pathname: string): PageMeta {
  const match = [...pages]
    .sort((a, b) => b.href.length - a.href.length)
    .find((page) => (page.href === "/" ? pathname === "/" : pathname === page.href || pathname.startsWith(`${page.href}/`)));
  return match ?? { title: "Leilo", description: "" };
}