/**
 * Data issues: the one file to edit when a workflow or scheduled task changes owner or a rule changes.
 *
 * The app only REPORTS these. It never writes to HubSpot to fix them. Each issue names the HubSpot property
 * involved and the workflow or task that is expected to keep that property right, so a growing count points
 * at the workflow that is behind.
 */

import { SALES_FOLLOW_UP } from "@/config/sales-follow-up";

export type OwnerKey =
  | "refresh-2027"
  | "kehe-weekly"
  | "dsd-weekly"
  | "direct-weekly"
  | "monthly-classification"
  | "mid-month-cleanup"
  | "sku-crosswalk"
  | "kehe-po-entry"
  | "sales-follow-up";

export const OWNERS: Record<OwnerKey, { label: string; note: string }> = {
  "refresh-2027": {
    label: "2027 Refresh workflows",
    note: "HubSpot Type and Lead Status.",
  },
  "kehe-weekly": {
    label: "KEHE weekly scheduled task (Mondays)",
    note: "KEHE fields and #K- orders.",
  },
  "dsd-weekly": {
    label: "DSD weekly scheduled task (Thursdays)",
    note: "DSD fields, DSD Partner, and #DSD- orders.",
  },
  "direct-weekly": {
    label: "Direct weekly scheduled task (Tuesdays)",
    note: "Direct card fields and Ordering Method.",
  },
  "monthly-classification": {
    label: "Monthly distributor check / classification rules",
    note: "Industry Type and Distributor Territory.",
  },
  "mid-month-cleanup": {
    label: "Mid-month cleanup task",
    note: "Missing company links, parent/child structure, and company data.",
  },
  "sku-crosswalk": {
    label: "SKU crosswalk sheet",
    note: "HubSpot line item names and the Master SKU each one is (GOOGLE_SHEET_SKU_CROSSWALK_ID).",
  },
  "kehe-po-entry": {
    label: "KEHE PO entry",
    note: "KEHE POs entered as #B- orders: Notes names the DC (for example DC55), and each line item is a SKU on the crosswalk sheet.",
  },
  "sales-follow-up": {
    label: "Sales follow-up",
    note: "Outreach that is overdue. The owner of each row is the HubSpot company owner.",
  },
};

/** Display order of the groups on the Data issues page. */
export const OWNER_ORDER: OwnerKey[] = [
  "refresh-2027",
  "kehe-weekly",
  "dsd-weekly",
  "direct-weekly",
  "monthly-classification",
  "mid-month-cleanup",
  "sku-crosswalk",
  "kehe-po-entry",
  "sales-follow-up",
];

/** HubSpot property (internal name) to the system expected to own it. */
export const PROPERTY_OWNERS: Record<string, OwnerKey> = {
  type: "refresh-2027",
  hs_lead_status: "refresh-2027",
  kehe_internal_company_name: "kehe-weekly",
  dsd_partner: "dsd-weekly",
  dsd_internal_company_name: "dsd-weekly",
  ordering_method: "direct-weekly",
  industry_type: "monthly-classification",
  distributor_territory: "monthly-classification",
  hs_parent_company_id: "mid-month-cleanup",
  address: "mid-month-cleanup",
};

export type IssueTypeKey =
  | "type_mismatch"
  | "customer_type_mismatch"
  | "missing_industry_type"
  | "unclassified_orders"
  | "chain_name_only"
  | "dsd_no_through"
  | "dsd_unknown_partner"
  | "followup_key_no_contact"
  | "followup_at_risk_no_outreach"
  | "followup_new_no_contact"
  | "followup_overdue_tasks"
  | "unmapped_sku_line"
  | "kehe_po_unmatched"
  | "geocode_failed"
  | "geocode_approximate";

export type IssueTypeConfig = {
  key: IssueTypeKey;
  title: string;
  /** What the app saw, in one or two plain sentences. */
  explanation: string;
  /** Internal name of the HubSpot property involved. */
  property: string;
  /** Label shown for the property. */
  propertyLabel: string;
  owner: OwnerKey;
};

export const ISSUE_TYPES: IssueTypeConfig[] = [
  {
    key: "type_mismatch",
    title: "Accounts whose HubSpot Type disagrees with their orders",
    explanation:
      "The status the app calculates from paid orders (best status among the account's locations) is different from the account's Type in HubSpot, or the account has paid orders but no usable Type.",
    property: "type",
    propertyLabel: "Type",
    owner: PROPERTY_OWNERS.type,
  },
  {
    key: "customer_type_mismatch",
    title: "Customer type mismatch: HubSpot and paid orders disagree on whether a location is a customer",
    explanation:
      "The Retailer Map, Find Us and the customer counts use the HubSpot Type. This list checks it against paid orders, one location at a time: HubSpot says Key, Mature, New or At Risk Customer but ARK finds no paid order in the last 180 days, or ARK finds one but HubSpot says Past Customer, another type or nothing. Each row gives the likely reason. Distributors, chain parents that do not order, and self-distribution stores (supplied by their chain) are left out.",
    property: "type",
    propertyLabel: "Type",
    owner: PROPERTY_OWNERS.type,
  },
  {
    key: "missing_industry_type",
    title: "Companies missing Industry Type",
    explanation:
      "HubSpot companies with no Industry Type, looked up by HubSpot company ID. Companies that have ordered are listed first; their sales land in \"Needs a type\".",
    property: "industry_type",
    propertyLabel: "Industry Type",
    owner: PROPERTY_OWNERS.industry_type,
  },
  {
    key: "unclassified_orders",
    title: "Unclassified orders",
    explanation:
      "Paid orders that do not match Direct, KEHE, DSD, or UNFI. The company's Ordering Method or the order number prefix does not say which channel the order belongs to.",
    property: "ordering_method",
    propertyLabel: "Ordering Method",
    owner: PROPERTY_OWNERS.ordering_method,
  },
  {
    key: "chain_name_only",
    title: "Chain-name-only stores with no parent company record",
    explanation:
      "The store has a chain name in HubSpot (from the KEHE or UNFI internal company name) but is not associated to a parent company, so it cannot roll up under its chain.",
    property: "hs_parent_company_id",
    propertyLabel: "Parent company",
    owner: PROPERTY_OWNERS.hs_parent_company_id,
  },
  {
    key: "dsd_no_through",
    title: "DSD partners with no sales through data",
    explanation:
      "Distributors listed in the DSD partner table (src/config/dsd-partners.ts) that have no retailer orders attributed to them. Distributors outside the table, such as Austin Wholesale Supply or Botanical Channel, show \"No sales through data provided\" on their page. That is expected and is not listed here.",
    property: "dsd_partner",
    propertyLabel: "DSD Partner",
    owner: PROPERTY_OWNERS.dsd_partner,
  },
  {
    key: "dsd_unknown_partner",
    title: "DSD orders with an unknown partner label",
    explanation:
      "DSD sales-through orders whose DSD Partner and Source Store are both missing from the DSD partner table, so they cannot be credited to a distributor. The app does not guess from names. Fix the order in HubSpot, or add the label to the table.",
    property: "dsd_partner",
    propertyLabel: "DSD Partner",
    owner: PROPERTY_OWNERS.dsd_partner,
  },
  {
    key: "followup_key_no_contact",
    title: "Key accounts with no logged contact",
    explanation: `Key Customer accounts with no note, call, email or meeting logged on the account or its locations for ${SALES_FOLLOW_UP.keyAccountNoContactDays} days or more.`,
    property: "hubspot_owner_id",
    propertyLabel: "Company owner",
    owner: "sales-follow-up",
  },
  {
    key: "followup_at_risk_no_outreach",
    title: "At-risk accounts with no outreach",
    explanation: `At Risk accounts with no call, email or meeting logged for ${SALES_FOLLOW_UP.atRiskNoOutreachDays} days or more.`,
    property: "hubspot_owner_id",
    propertyLabel: "Company owner",
    owner: "sales-follow-up",
  },
  {
    key: "followup_new_no_contact",
    title: "New accounts with no contact since their first order",
    explanation: `Accounts whose first order was in the last ${SALES_FOLLOW_UP.newAccountWindowDays} days and have no note, call, email or meeting logged since.`,
    property: "hubspot_owner_id",
    propertyLabel: "Company owner",
    owner: "sales-follow-up",
  },
  {
    key: "followup_overdue_tasks",
    title: "Overdue open HubSpot tasks on accounts and distributors",
    explanation: "Open HubSpot tasks past their due date, linked to an ordering account, a parent account, or a distributor.",
    property: "hubspot_owner_id",
    propertyLabel: "Company owner",
    owner: "sales-follow-up",
  },
  {
    key: "unmapped_sku_line",
    title: "Unmapped SKU line item",
    explanation:
      "HubSpot line item names that are not on the SKU crosswalk sheet for their pipeline, so they do not count toward PODs or products. Their orders still count in revenue. The app does not guess: add the name to the sheet, and the next HubSpot sync picks it up.",
    property: "line_item_name",
    propertyLabel: "Line item name",
    owner: "sku-crosswalk",
  },
  {
    key: "kehe_po_unmatched",
    title: "KEHE POs that cannot be matched to the stock reports",
    explanation:
      "KEHE POs (#B- orders to KEHE) from the last 180 days whose DC cannot be told, or with a line item that maps to no SKU on the KEHE stock report. The DC comes from Notes (DC55, DC 55) or, when Notes name none, the shipping address. The app does not guess: until it is fixed, Stock Status leaves the PO or line out of the PO matching.",
    property: "hs_order_note",
    propertyLabel: "Notes",
    owner: "kehe-po-entry",
  },
  {
    key: "geocode_failed",
    title: "Locations that failed geocoding",
    explanation:
      "The US Census Geocoder found no match, found a tie, or the company has no street address to look up. The location has no map pin.",
    property: "address",
    propertyLabel: "Street address",
    owner: PROPERTY_OWNERS.address,
  },
  {
    key: "geocode_approximate",
    title: "Locations with a low-quality geocode",
    explanation:
      "The Census matched the address but flagged it as a non-exact match, so the pin may sit on the wrong block. Check the street, city, and ZIP.",
    property: "address",
    propertyLabel: "Street address",
    owner: PROPERTY_OWNERS.address,
  },
];

export const ISSUE_TYPE_KEYS = ISSUE_TYPES.map((issue) => issue.key);

export function issueConfig(key: string) {
  return ISSUE_TYPES.find((issue) => issue.key === key) ?? null;
}
