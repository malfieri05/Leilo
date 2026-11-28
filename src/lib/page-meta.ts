export type PageMeta = {
  title: string;
  description: string;
};

const pages: { href: string; title: string; description: string }[] = [
  {
    href: "/sales",
    title: "Sales Overview",
    description: "",
  },
  {
    href: "/",
    title: "Overview",
    description:
      "Synced revenue by ordering method is first. The cards and charts below stay labeled as sample data until that source has landed rows.",
  },
  {
    href: "/leads",
    title: "New Business",
    description:
      "Past customers and upsell gaps by KEHE, Direct, and DSD, ranked highest revenue first. At Risk and outbound LinkedIn / caller tools are here too. Health is as of today.",
  },
  {
    href: "/spins",
    title: "SPINS Data",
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
    title: "SKU info",
    description:
      "The B2B master price list: pack counts, UPCs, and FOB, delivered, and DSD prices. Supplement facts panels come later.",
  },
  {
    href: "/promos",
    title: "Marketing",
    description:
      "Promotion calendar for KEHE, UNFI, DSD, and Direct in calendar, agenda, or matrix view. Promotion forms and sampling files open below.",
  },
  {
    href: "/finance",
    title: "Finance",
    description:
      "Grocery ROI parameters workbook and placeholders for DSD promotion inputs, Glimpse billbacks, and QuickBooks. Retailer grocery spend calculator is planned.",
  },
  {
    href: "/tracking",
    title: "Sample / Order Tracking",
    description:
      "Sample, POS or merch, and in-transit B2B LTL tracking. ShipStation for Shopify-tagged orders; BOLs for TLs for B- and #B- rows. Lines drop off 21 days after delivery.",
  },
  {
    href: "/locator",
    title: "Store list",
    description:
      "Live doors from the company Leilo locations Google Sheet. Region comes from the retailer address; map pins need coordinates.",
  },
  {
    href: "/reference/business-structure",
    title: "Leilo business structure",
    description:
      "Org, four ordering methods, and where data lives today. Source: docs/diagrams/leilo-business-structure.mmd (from ARK Brain).",
  },
  {
    href: "/sources",
    title: "Sources",
    description:
      "Each system, how it connects, and the last time a sync succeeded. Credentials are created in the vendor admin and kept in environment variables. Staff portal passwords are not used.",
  },
  {
    href: "/map",
    title: "Map",
    description:
      "Retail doors from the Leilo locations sheet plus a DSD coverage map from HubSpot Distributor Territory. Filter retail pins to accounts that ordered within 90 or 150 days.",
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
      "Shopify billing accounts enriched with HubSpot Industry Type, Customer Type, and ordering method when company names match.",
  },
  {
    href: "/products",
    title: "Products",
    description: "SKU mix for canned kava tonics. Placeholder shares until we hook sell-through by flavor.",
  },
  {
    href: "/territories",
    title: "Territories",
    description: "Regional revenue, door count, and a coarse velocity flag. Door locations are on the Map tab.",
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