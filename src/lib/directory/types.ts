import type { VelocityCell } from "@/lib/pods/velocity-model";
import type { ParentRunRate, RunRate } from "@/lib/run-rate";
import type { RangeKey, RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Directory vocabulary.
 * - A LOCATION is the HubSpot company an order is attached to.
 * - An ACCOUNT is the chain root of a location (single stores are their own account).
 * Every count here says which one it is. See docs/directory-definitions.md.
 */
export type DirectoryLevel = "accounts" | "locations";

export const DIRECTORY_STATUSES = ["key", "mature", "new", "at-risk", "past"] as const;
export type DirectoryStatus = (typeof DIRECTORY_STATUSES)[number];

export const DIRECTORY_STATUS_LABELS: Record<DirectoryStatus, string> = {
  key: "Key",
  mature: "Mature",
  new: "New",
  "at-risk": "At risk",
  past: "Past customer",
};

export type BuysThroughChannel = "Direct" | "KEHE" | "UNFI" | "DSD";

export type BuysThrough = {
  channels: BuysThroughChannel[];
  /** DSD partner slugs seen on this record's DSD orders. */
  dsdPartners: string[];
};

/** Region and period the numbers are for. Same URL params as the sales pages. */
export type DirectoryScope = {
  region: RegionKey;
  range: RangeKey;
  periodLabel: string;
  from: string | null;
  to: string | null;
  compareFrom: string | null;
  compareTo: string | null;
  today: string;
  /** Status and "last 90 days" windows end here: the period end, or today. */
  asOf: string;
};

export type DirectoryFilters = {
  q: string;
  industry: string[];
  status: DirectoryStatus[];
  /** direct | kehe | unfi | dsd | a DSD partner slug. */
  through: string[];
  state: string;
  owner: string;
  /** Days since last order must be at most this many. Empty means any. Kept for older links. */
  lastOrderWithin: "" | "30" | "60" | "90" | "180" | "365";
  /** Last order date range, YYYY-MM-DD. Either end can be empty. */
  lastOrderFrom: string;
  lastOrderTo: string;
  /** Accounts only. */
  structure: "" | "single" | "multi";
  /** Locations only: restrict to one account (chain root id). */
  accountId: string | null;
  /** Only accounts or locations the Reorder Radar flags as overdue today. */
  overdue: boolean;
  sort: string;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export type Loaded<T> =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "not-found" }
  | { state: "redirect"; to: string }
  | { state: "ready"; data: T };

export type StatusCounts = Record<DirectoryStatus | "none", number>;

export type ListPage<Row> = {
  rows: Row[];
  /** Rows matching every filter, before paging. */
  total: number;
  page: number;
  pageSize: number;
  /** Counts per status with every filter applied except status. Level is the list's own level. */
  statusCounts: StatusCounts;
  /** Whole directory for this region: not narrowed by filters or period. */
  universe: { accounts: number; locations: number };
  scope: DirectoryScope;
  filters: DirectoryFilters;
  industryOptions: string[];
  stateOptions: string[];
  ownerOptions: string[];
};

export type AccountRow = {
  id: string;
  name: string;
  hubspotId: string | null;
  hubspotUrl: string | null;
  industryType: string | null;
  /** Best status among the account's locations, computed from orders. Not the HubSpot Type. */
  status: DirectoryStatus | null;
  hubspotType: string | null;
  buysThrough: BuysThrough;
  states: string[];
  owner: string | null;
  /** HubSpot companies in the chain, plus the account itself when it orders. */
  totalLocations: number;
  /** Locations with a paid order in the selected period. */
  orderingLocations: number;
  /** orderingLocations / totalLocations, 0 to 100. */
  penetrationPct: number | null;
  isMultiLocation: boolean;
  /** HubSpot carries a chain name for this company but no parent company record. */
  noParentRecord: boolean;
  lastOrder: string | null;
  firstOrder: string | null;
  periodRevenue: number;
  priorRevenue: number;
  lifetimeRevenue: number;
  changePct: number | null;
  periodOrders: number;
  /** Can PODs: distinct can flavors bought in the last 90 days (field keeps its old name). The four POD counts are never added together. */
  skusCarried: number;
  /** Kava powder PODs: distinct drink-mix flavors (Berry, Lemon Lime, Orange) bought in the last 90 days. */
  mixPods: number;
  /** Kava extract PODs: locations (this one: 0 or 1; an account: its locations) that bought Kava Extract in the same 90 days. */
  extractPods: number;
  /** Kava flakes PODs: the same, for Kava Flakes. */
  flakesPods: number;
  /** Bought cans whose flavor was not reported (such as DSD "Assorted") in the same 90 days. */
  cansUnreported: boolean;
  /** Active can and Kava powder flavors on the crosswalk sheet: the "of 6" and "of 3". */
  canPodsOf: number;
  mixPodsOf: number;
  /** Formats bought in the same window: Single cans, 4-packs, Classic Variety, Mocktail Variety. */
  skuFormats: string[];
  /** Non-can product types bought in the same window, such as Kava Powders. */
  otherProducts: string[];
  /** Average monthly revenue (src/lib/run-rate.ts). */
  runRate: ParentRunRate;
};

export type LocationRow = {
  id: string;
  name: string;
  hubspotId: string | null;
  hubspotUrl: string | null;
  accountId: string;
  accountName: string;
  /** False when the location is its own account and has no other locations. */
  hasParentAccount: boolean;
  /** HubSpot carries a chain name for this company but no parent company record. */
  noParentRecord: boolean;
  industryType: string | null;
  /** Order count and recency rules, as the dashboard Location snapshot. Past customer from HubSpot Type. */
  status: DirectoryStatus | null;
  hubspotType: string | null;
  buysThrough: BuysThrough;
  address: string | null;
  state: string | null;
  owner: string | null;
  lastOrder: string | null;
  firstOrder: string | null;
  periodRevenue: number;
  priorRevenue: number;
  lifetimeRevenue: number;
  changePct: number | null;
  periodOrders: number;
  /** Can PODs: distinct can flavors bought in the last 90 days (field keeps its old name). The four POD counts are never added together. */
  skusCarried: number;
  /** Kava powder PODs: distinct drink-mix flavors (Berry, Lemon Lime, Orange) bought in the last 90 days. */
  mixPods: number;
  /** Kava extract PODs: locations (this one: 0 or 1; an account: its locations) that bought Kava Extract in the same 90 days. */
  extractPods: number;
  /** Kava flakes PODs: the same, for Kava Flakes. */
  flakesPods: number;
  /** Bought cans whose flavor was not reported (such as DSD "Assorted") in the same 90 days. */
  cansUnreported: boolean;
  /** Active can and Kava powder flavors on the crosswalk sheet: the "of 6" and "of 3". */
  canPodsOf: number;
  mixPodsOf: number;
  /** Formats bought in the same window: Single cans, 4-packs, Classic Variety, Mocktail Variety. */
  skuFormats: string[];
  /** Non-can product types bought in the same window, such as Kava Powders. */
  otherProducts: string[];
  /** Average monthly revenue (src/lib/run-rate.ts). */
  runRate: (RunRate & { selfDistribution: boolean; share: number }) | null;
};

export type MonthlyRevenue = {
  currentYear: number;
  priorYear: number;
  /** January to December. */
  current: number[];
  prior: number[];
  /** The month `asOf` falls in, stopped on that day in both years. */
  toDate: { current: number; prior: number };
};

export type OrderHistoryRow = {
  id: string;
  reference: string;
  shipDate: string;
  revenue: number;
  channel: BuysThroughChannel;
  partner: string | null;
  locationId: string;
  locationName: string;
};

/** A flavor (POD), a format, or a non-can product on the SKU panel. */
export type SkuKind = "flavor" | "format" | "other";

export type SkuRow = {
  /** Unique key: kind plus item, such as "flavor:Pina Colada". */
  sku: string;
  name: string;
  kind: SkuKind;
  /** "Flavors", "Formats", or the product type of a non-can product. */
  group: string;
  /** Extra detail, such as which flavors come as 4-packs in this channel. */
  note?: string;
  periodRevenue: number;
  lastOrdered: string | null;
  locations: number;
  /** Ordered in the 90 days up to `asOf`, the same rule as the SKUs carried count. Distributors use 12 months. */
  carried?: boolean;
  /** Locations that ordered it in those 90 days. */
  carriedLocations?: number;
};

/** An item for the "Not carried" list. Not an authorized-SKU list. */
export type UpsellItem = { sku: string; name: string; kind: SkuKind; group: string; note?: string };

export type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
};

export type DetailExtras = {
  monthly: MonthlyRevenue;
  orders: OrderHistoryRow[];
  orderCount: number;
  skus: SkuRow[];
  /** What to suggest when not carried: the six flavors and active formats and products for this channel. */
  companySkus: UpsellItem[];
  contacts: ContactRow[];
  /** HubSpot notes are not synced. */
  notes: { available: false };
};

/** One way the account buys: direct, or through a distributor. */
export type AccountChannelRow = {
  channel: BuysThroughChannel;
  /** DSD partner slug. Empty for other channels and for DSD orders that name no partner. */
  partner: string;
  distributor: { label: string; href: string | null } | null;
  /** Paid revenue and orders in the selected period. */
  revenue: number;
  orders: number;
  lastOrder: string | null;
};

export type AccountDetail = {
  account: AccountRow;
  locations: AccountLocationRow[];
  channels: AccountChannelRow[];
  /** Street address of the account's own HubSpot company. */
  address: string | null;
  extras: DetailExtras;
  scope: DirectoryScope;
};

export type AccountLocationRow = LocationRow & {
  /** False for HubSpot child companies that have never placed a retailer order. */
  hasOrdered: boolean;
};

export type LocationDetail = {
  location: LocationRow & { hasOrdered: boolean };
  account: AccountRow | null;
  channels: AccountChannelRow[];
  /** KEHE product dollars for this store in the period. Null when KEHE reported none. */
  fill: { ordered: number; shipped: number; pct: number } | null;
  extras: DetailExtras;
  scope: DirectoryScope;
};

export type DistributorKind = "dsd" | "kehe" | "unfi" | "other";
export const DISTRIBUTOR_STATUSES = ["active", "past", "prospect"] as const;
export type DistributorStatus = (typeof DISTRIBUTOR_STATUSES)[number];

export const DISTRIBUTOR_STATUS_LABELS: Record<DistributorStatus, string> = {
  active: "Active",
  past: "Past",
  prospect: "Prospect",
};

export const DISTRIBUTOR_KIND_LABELS: Record<DistributorKind, string> = {
  dsd: "DSD partner",
  kehe: "KEHE",
  unfi: "UNFI",
  other: "Other distributor",
};

export type DistributorFilters = {
  q: string;
  status: DistributorStatus[];
  kind: DistributorKind[];
  state: string;
  owner: string;
  sort: string;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export type DistributorRow = {
  id: string;
  name: string;
  hubspotId: string | null;
  hubspotUrl: string | null;
  kind: DistributorKind;
  status: DistributorStatus;
  industryType: string | null;
  hubspotType: string | null;
  owner: string | null;
  territory: string | null;
  /** States the territory touches, for the State / territory filter. The company's own state when it names none. */
  states: string[];
  address: string | null;
  /** Key used to match retailer orders: a DSD partner slug, "kehe", or "unfi". Null when none matches. */
  throughKey: string | null;
  /** Every raw order key that maps to this distributor, for example dsd:lad. */
  throughKeys: string[];
  /** Date of the first paid order Leilo sold to this distributor (invoice date). */
  firstOrderDate: string | null;
  /** False when no retailer orders are attributed to this distributor (no sales-through data). */
  hasThroughData: boolean;
  lastOrder: string | null;
  salesTo: number;
  priorSalesTo: number;
  salesThrough: number;
  priorSalesThrough: number;
  accountsServed: number;
  locationsServed: number;
  /** Can PODs: distinct can flavors in the last 12 months, through it or bought by it. The four POD counts are never added together. */
  skusCarried: number;
  /** Kava powder PODs (drink-mix flavors) over the same 12 months. */
  mixPods: number;
  /** Kava extract / Kava flakes PODs: locations served (or the distributor itself) that bought it in the same 12 months. */
  extractPods: number;
  flakesPods: number;
  cansUnreported: boolean;
  /** Active can and Kava powder flavors on the crosswalk sheet: the "of 6" and "of 3". */
  canPodsOf: number;
  mixPodsOf: number;
  skuFormats: string[];
  otherProducts: string[];
  /** Product dollars shipped / ordered. KEHE only; null elsewhere. */
  fillRatePct: number | null;
  /** Sales per POD per week through this distributor in the period. Null without retailer orders. */
  velocity?: { can: VelocityCell; powder: VelocityCell } | null;
};

export type DistributorListPage = {
  rows: DistributorRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Distributors per tile, after search, state, and owner. See `tileStatuses` for the status each tile counts. */
  tileCounts: Record<DistributorKind | "all" | "past", number>;
  /** Every distributor in HubSpot by status, not narrowed by filters. */
  universe: Record<DistributorStatus, number>;
  scope: DirectoryScope;
  filters: DistributorFilters;
  ownerOptions: string[];
  stateOptions: string[];
};

export type DistributorMonthly = {
  /** Calendar months in the selected period's year, January to December. Nothing after `asOf` is counted. */
  year: number;
  salesTo: number[];
  salesThrough: number[];
};

export type DistributorDetail = {
  distributor: DistributorRow;
  /** Every HubSpot company record behind this page (same-name records share it). */
  companyIds: string[];
  /** Whether the SKU list comes from retailer orders through it, or from its own orders. */
  skusFrom: "through" | "to";
  monthly: DistributorMonthly;
  skusCarried: SkuRow[];
  skusNotCarried: UpsellItem[];
  contacts: ContactRow[];
  notes: { available: false };
  /** Parsed HubSpot Distributor Territory, same parser as the DSD territory map. */
  territoryGeometry: {
    states: string[];
    counties: { state: string; name: string }[];
    metros: { place: string; hint: string; lat: number | null; lng: number | null }[];
  };
  /** Stored map point for the distributor itself. */
  pin: { lat: number; lng: number } | null;
  /** Locations served in the period whose address has a stored map point, up to 1,000, largest first. */
  servedPins: { id: string; name: string; state: string | null; lat: number; lng: number; salesThrough: number }[];
  retailerAccounts: ServedRetailerRow[];
  retailerLocations: ServedRetailerRow[];
  scope: DirectoryScope;
};

export type ServedRetailerRow = {
  id: string;
  name: string;
  /** Set on location rows. */
  accountId: string | null;
  accountName: string | null;
  industryType: string | null;
  status: DirectoryStatus | null;
  lastOrder: string | null;
  salesThrough: number;
};
