export const orderingMethods = ["Direct", "DSD", "KEHE", "UNFI", "Unclassified"] as const;
export type OrderingMethod = (typeof orderingMethods)[number];

export const directions = ["direct", "to", "through"] as const;
export type SalesDirection = (typeof directions)[number];

export type HubSpotContactDraft = {
  externalId: string;
  companyExternalId: string;
  fullName: string;
  email: string | null;
};

export type HubSpotTicketStageDraft = {
  id: string;
  label: string;
  displayOrder: number;
  isClosed: boolean;
};

export type HubSpotTicketPipelineDraft = {
  pipelineId: string;
  label: string;
  kind: "dtc" | "b2b";
  stages: HubSpotTicketStageDraft[];
};

export type HubSpotTicketDraft = {
  externalId: string;
  pipelineId: string;
  pipelineKind: "dtc" | "b2b";
  stageId: string;
  stageLabel: string;
  stageDisplayOrder: number;
  subject: string;
  description: string | null;
  priority: string | null;
  ownerId: string | null;
  ownerName: string | null;
  createdAt: string | null;
  closedAt: string | null;
  isClosed: boolean;
};

export type AccountDraft = {
  externalId: string;
  name: string;
  address: string | null;
  region: string | null;
  industryType: string | null;
  customerType: string | null;
  orderingMethod: string | null;
  distributorTerritory?: string | null;
  dsdPartner?: string | null;
  ownerName?: string | null;
  /** HubSpot parent company id. Undefined means this pull did not read the property. */
  parentExternalId?: string | null;
  /** HubSpot company zip. Undefined means this pull did not read the property. */
  postalCode?: string | null;
  /** KEHE or UNFI internal chain name. Undefined means this pull did not read it. */
  chainName?: string | null;
};

export type LineDraft = {
  sku: string | null;
  productType: string | null;
  quantity: number | null;
  revenue: number | null;
  casesOrdered?: number | null;
  casesShipped?: number | null;
  /** HubSpot line item name as read, before mapping. Null for non-HubSpot lines and orders with no line items. */
  lineName?: string | null;
  /** HubSpot pipeline the name was matched in: Order Pipeline, KEHE Orders, or DSD to Retailer Orders. */
  linePipeline?: string | null;
};

export type KeheInventoryDraft = {
  dcCode: string;
  dcName: string;
  rowKind: "sku" | "subtotal";
  upc: string;
  sku: string | null;
  description: string | null;
  qtyOnHand: number | null;
  qtyOnPo: number | null;
  weeksOnHand: number | null;
  weeksOnPo: number | null;
  qtyOnSalesOrder: number | null;
  vendorCasePack: number | null;
};

export type OrderDraft = {
  externalId: string;
  accountExternalId: string | null;
  orderingMethod: OrderingMethod;
  direction: SalesDirection;
  shipDate: string | null;
  /** HubSpot `fulfilled_date`. Null means the order is not fulfilled yet. */
  fulfilledDate?: string | null;
  /** True once this sync read `fulfilled_date`, including when HubSpot left it blank. */
  fulfillmentRead?: boolean;
  revenue: number | null;
  /** HubSpot `hs_shipping_cost`. Topline revenue still includes it. */
  shippingCost?: number | null;
  currency: string | null;
  tags: string;
  excludeFromDirect: boolean;
  partner: string;
  /**
   * HubSpot DSD orders only. Raw `dsd_partner` (or `dsd_distributor`) and `hs_source_store`, plus the partner they
   * resolve to in `src/config/dsd-partners.ts`. Key and company id are null when the order names no configured partner.
   */
  dsdLabel?: string | null;
  sourceStore?: string | null;
  dsdPartnerKey?: string | null;
  dsdPartnerCompanyId?: string | null;
  /** True once the sync read these fields, so unresolved orders are still stamped. */
  dsdRead?: boolean;
  /** HubSpot order record id. Order drawers link to HubSpot with it. HubSpot orders only. */
  hubspotObjectId?: string | null;
  /** HubSpot `hs_order_name`, such as #K-1234. Lets KEHE, UNFI and DSD rows find their HubSpot record. */
  hubspotOrderName?: string | null;
  /** An old #FL- or Airgoods-numbered Direct order (hubspot-old-direct.ts). */
  oldDirect?: boolean;
  /** Shopify order name, such as #B-2586, used to join ShipStation tracking. */
  reference?: string | null;
  shipCompany?: string | null;
  /** HubSpot order shipping state, `hs_shipping_address_state`. Two letters when we can read it. */
  shipRegion?: string | null;
  /** HubSpot order shipping city, `hs_shipping_address_city`. Used to name the KEHE or UNFI DC. */
  shipCity?: string | null;
  /** KEHE `kehe_product_ordered` (fallback `product_ordered`). Null when the pull did not read it. */
  productOrdered?: number | null;
  /** KEHE `kehe_product_shipped`. Blank shipped with dollars ordered is stored as 0. */
  productShipped?: number | null;
  /** KEHE report week: external created date, else processed date. Never HubSpot create time. */
  reportWeek?: string | null;
  pipelineId?: string | null;
  pipelineStage?: string | null;
  lines: LineDraft[];
};

export type ShipmentDraft = {
  externalId: string;
  orderExternalId: string | null;
  status: string | null;
  deliveredAt: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl?: string | null;
  destination?: string | null;
  relevantUntil: string | null;
  shipDate?: string | null;
  landDate?: string | null;
  bol?: string | null;
  proNumber?: string | null;
};

export type RawDraft = {
  kind: "sale" | "reference" | "category" | "shipment";
  externalId: string | null;
  payload: unknown;
};

export type SpinsRowDraft = {
  reportKind: string;
  periodWeeks: number;
  brand: string | null;
  itemLabel: string | null;
  upc: string | null;
  retailer: string | null;
  geography: string | null;
  dollars: number | null;
  units: number | null;
  rank: number | null;
  dollarsPct: number | null;
  unitsPct: number | null;
  included: boolean;
  payload: Record<string, string>;
};

export type SkuCatalogDraft = {
  catalogKey: string;
  effectiveDate: string | null;
  category: string;
  itemNumber: string | null;
  keheEsn: string | null;
  unitUpc: string | null;
  caseUpc: string | null;
  gtin: string | null;
  ranking: number | null;
  description: string;
  innerPack: string | null;
  masterPack: number | null;
  unitSize: string | null;
  fobUnit: number | null;
  fobInner: number | null;
  fobCase: number | null;
  deliveredUnit: number | null;
  deliveredInner: number | null;
  deliveredCase: number | null;
  dsdUnit: number | null;
  dsdInner: number | null;
  dsdCase: number | null;
  msrp: number | null;
  logistics: Record<string, string>;
  isFourPack: boolean;
  format: "single" | "four-pack" | "stick";
  supplementFactsUrl: string | null;
  payload: string[];
};

export type PromoEventDraft = {
  eventKey: string;
  account: string;
  accountType: string | null;
  distributor: string | null;
  channel: string;
  year: number;
  month: number;
  monthLabel: string;
  summary: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  rowOrder: number;
  notes: string | null;
};

export type PromoMatrixRow = {
  account: string;
  accountType: string;
  distributor: string;
  channel: string;
  notes: string | null;
  cells: string[];
};

export type PromoSnapshotDraft = {
  title: string;
  sourceNote: string;
  months: string[];
  rows: PromoMatrixRow[];
};

export type StoreLocatorDoorDraft = {
  doorKey: string;
  name: string;
  address: string | null;
  city: string | null;
  region: string | null;
  channel: string | null;
  website: string | null;
  phone: string | null;
  hours: string | null;
  lat: number | null;
  lng: number | null;
  lastUpdated: string | null;
  payload: Record<string, string>;
};

export type ArkBrainSnapshotDraft = {
  documentId: string;
  title: string;
  body: string;
  driveModifiedAt: string | null;
  sourceUrl: string;
};

export type PullResult = {
  message: string;
  rowCount: number;
  skipped?: boolean;
  accounts: AccountDraft[];
  orders: OrderDraft[];
  hubspotContacts?: HubSpotContactDraft[];
  hubspotTickets?: HubSpotTicketDraft[];
  hubspotTicketPipelines?: HubSpotTicketPipelineDraft[];
  shipments: ShipmentDraft[];
  raw: RawDraft[];
  /** HubSpot slices omit raw payloads so a catch-up does not store every order JSON. */
  skipRaw?: boolean;
  inventory?: KeheInventoryDraft[];
  spinsRows?: SpinsRowDraft[];
  skuCatalog?: SkuCatalogDraft[];
  promoEvents?: PromoEventDraft[];
  promoSnapshot?: PromoSnapshotDraft;
  storeLocatorDoors?: StoreLocatorDoorDraft[];
  arkBrainSnapshot?: ArkBrainSnapshotDraft;
};

export type SyncResult = {
  ok: boolean;
  message: string;
  /** HubSpot checkpoint still has another slice. */
  continue?: boolean;
};

/** Last sync note on Sources actions; `null` before the first run. */
export type SyncState = SyncResult | null;
