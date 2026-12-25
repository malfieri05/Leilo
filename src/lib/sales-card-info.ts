/** Short hover copy for sales cards. Display only. */

export const OVERVIEW_TOTAL_TIP =
  "HubSpot order totals for #B- orders, plus orders tagged RepRally or Faire, by ship date in this period and region. Older direct orders from 2022 (#FL-) and 2023 (Airgoods numbers) are included. Only orders above $0 are included. Unfulfilled revenue is the part of this total with no fulfill date yet, or a fulfill date still ahead of today.";

export const OVERVIEW_METHOD_TIPS: Record<"Direct" | "KEHE" | "DSD" | "UNFI", string> = {
  Direct:
    "Sales-to revenue classified as Direct: the same overview orders that are not KEHE, UNFI, a DSD distributor industry, Mainline, or unclassified. California and the Southeast use the shipping address.",
  KEHE: "Sales-to revenue on overview orders whose company name is KEHE Distributors, LLC. This is the invoice to KEHE, not #K- retailer sales.",
  UNFI: "Sales-to revenue on overview orders whose company name contains the word UNFI. This is the invoice to UNFI, not #U- retailer sales.",
  DSD: "Sales-to revenue on overview orders whose company industry is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor.",
};

export const OVERVIEW_THROUGH_TIP =
  "Distinct retailer companies with a sales-through order on this channel in the period. The dollar amount is that through revenue, not the sales-to invoice on the card above.";

export const OVERVIEW_REVENUE_CHART_TIP =
  "The same overview revenue as Total revenue, plotted by ship date across this period.";

export const OVERVIEW_CHANNEL_TREND_TIP =
  "Direct, KEHE, DSD, and UNFI revenue over time, using the same sales-to rules as the method cards. Unclassified revenue is not its own line.";

export const OVERVIEW_INDUSTRY_TIP =
  "Retailer revenue and location counts by HubSpot industry type for orders in this period. The count is LOCATIONS: each HubSpot company an order is attached to, counted once. Nationwide uses Direct orders plus KEHE, DSD, and UNFI sales through. A blank industry is Needs a type, kept at the bottom of the list.";

export const OVERVIEW_SKU_TIP =
  "Line-item revenue by SKU for orders in this period. Nationwide uses the same sales-to orders as the revenue cards. California and the Southeast use retailer orders that landed in the region, including sales through. Lines with no amount are left out.";

export const OVERVIEW_PRODUCT_TYPE_TIP =
  "The same line-item revenue as Revenue by SKU, grouped into product families. Unmapped lines stay in Unmapped when that group has revenue.";

export const OVERVIEW_RETAILERS_TIP =
  "Distinct retailer locations or parent accounts with a Direct or KEHE, DSD, or UNFI sales-through order in each bucket. The period total counts each location or account once for the whole period, so it can be lower than the sum of the buckets.";

export const OVERVIEW_MONTHLY_LOCATION_TIP =
  "For each industry type, locations with revenue above $0 in this period. Avg monthly revenue averages those locations' monthly revenue across every retailer channel, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year as a customer, its revenue ÷ months since its first order. Locations under 60 days are left out and counted as too early. AOV is period revenue divided by order count.";

export const OVERVIEW_CUSTOMER_TYPE_TREND_TIP =
  "Month-end counts using the Location snapshot rules. Key, Mature, New, and At Risk come from paid order count and recency. Total customer locations is those four combined. Past customer locations use the current HubSpot Type, counted once the location has ordered. Every count is LOCATIONS: HubSpot companies an order is attached to.";

export function channelCustomerTypeTrendTip(method: string) {
  return `Month-end counts for companies whose HubSpot ordering method includes ${method}. Key, Mature, New, and At Risk come from paid order count and recency on ${method} orders. Total customer locations is those four combined. Past customer locations use the current HubSpot Type, counted once the company has ordered on ${method}. Every count is LOCATIONS.`;
}

export const OVERVIEW_ACCOUNT_DETAILS_TIP =
  "Period revenue on Direct orders plus KEHE, DSD, and UNFI sales through. Locations are store companies. Accounts roll stores up to the HubSpot parent. The industry filter only changes the lists.";

export const OVERVIEW_COHORT_TIP =
  "Accounts in the Location snapshot group named in the title, for this period and region.";

export const OVERVIEW_TIERED_TIP =
  "Direct accounts and locations with period revenue above $0, excluding distributor industries. The list is ranked by period revenue, then the top 15% and top 30% are taken by count.";

export const DIRECT_TOTAL_TIP =
  "HubSpot revenue on Direct orders in this period and region: #B- and RepRally or Faire retailer orders, excluding KEHE, UNFI, and DSD distributor companies. Older direct orders from 2022 (#FL-) and 2023 (Airgoods numbers) are included. The chart uses the same orders by ship date.";

export function directActivityTip(kind: "locations" | "accounts", days: number) {
  const who =
    kind === "locations"
      ? "Direct store companies"
      : "Direct parent companies, with a standalone store counting as one account";
  return `Distinct ${who} with a Direct order shipped in the last ${days} days, as of today. This window ignores the selected period.`;
}

export const DIRECT_REVENUE_TREND_TIP =
  "Direct revenue by ship date in this period. Same Direct orders as Total revenue.";

export const DIRECT_RETAILERS_TIP =
  "Distinct Direct store companies or parent accounts with a Direct order in each bucket. Distributor industries and KEHE, UNFI, and DSD partner companies are excluded. The period total counts each one once for the whole period.";

export const OVERVIEW_LEADERS_TIP =
  "Store revenue across Direct, KEHE, DSD and UNFI in this period, highest first. Locations are each store. Accounts roll stores up to the HubSpot parent. On Accounts, average monthly revenue per location is the average of the account's locations' monthly revenue across all four channels, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year in the channel, its revenue ÷ months since its first order there. Locations under 60 days are left out and counted as too early. % of total revenue is the row's share of all four channels' revenue. % of channel revenue uses the row's main channel, the one where it spent the most (shown beside the number): its revenue in that channel divided by all revenue in that channel. On All time, the list and both shares cover the last 35 months.";

export const DIRECT_LEADERS_TIP =
  "Direct revenue in this period, highest first. Locations are each store. Accounts roll stores up to the HubSpot parent. On Accounts, average monthly revenue per location is the average of the account's locations' monthly revenue in this channel, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year in the channel, its revenue ÷ months since its first order there. Locations under 60 days are left out and counted as too early. % of total revenue is the row's share of revenue across Direct, KEHE, DSD and UNFI in the same period and region. % of channel revenue is its share of all Direct revenue in the period and region. On All time, the list and both shares cover the last 35 months.";

export const DIRECT_SKU_TIP =
  "Direct line-item revenue by product in this period. Product names use the master SKU list when the code matches.";

export const DIRECT_PRODUCT_TYPE_TIP =
  "Direct line-item revenue in this period, grouped into product families.";

export const DIRECT_INDUSTRY_TIP =
  "Direct revenue and location counts by HubSpot industry type for Direct orders in this period. The count is LOCATIONS, not parent accounts.";

export function channelLifetimeTip(channel: string) {
  return `Distinct ${channel} companies with at least one ${channel} order in this sales view. Each company is counted once.`;
}

export const KEHE_TOTAL_TIP =
  "HubSpot #B- invoice revenue to KEHE Distributors, LLC in this period and region. The chart uses those sales-to orders by ship date.";

export const KEHE_THROUGH_TIP =
  "HubSpot #K- sales through KEHE to retailers in this period. Retailer state is the company state.";

export const KEHE_LOCATIONS_TIP =
  "Distinct retailer companies with a KEHE #K- order in this period.";

export const KEHE_ACCOUNTS_TIP =
  "Distinct parent companies among KEHE through retailers in this period. A store with no parent counts as one account.";

export const KEHE_FILL_CARD_TIP =
  "Dollars shipped divided by dollars ordered on KEHE #K- orders in this period. Weeks that shipped $0 stay in the total.";

export const KEHE_REVENUE_TREND_TIP =
  "Sales through KEHE to retailers by ship date in this period.";

export const KEHE_SALES_TO_TREND_TIP =
  "Sales to KEHE by ship date in this period. These are HubSpot #B- invoices to KEHE Distributors, LLC. Each month stacks those invoices by the ship-to DC. Hover a month to see which DCs were invoiced and how much.";

export const KEHE_RETAILERS_TIP =
  "Distinct KEHE through store companies or parent accounts in each bucket. Distributor industries and partner companies are excluded. The period total counts each one once for the whole period.";

export const KEHE_LEADERS_TIP =
  "KEHE #K- revenue in this period, highest first. Locations are each store. Accounts roll stores up to the HubSpot parent. On Accounts, average monthly revenue per location is the average of the account's locations' monthly revenue in this channel, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year in the channel, its revenue ÷ months since its first order there. Locations under 60 days are left out and counted as too early. % of total revenue is the row's share of revenue across Direct, KEHE, DSD and UNFI in the same period and region. % of channel revenue is its share of all KEHE revenue in the period and region. On All time, every date counts.";

export const KEHE_SKU_TIP =
  "KEHE #K- line-item revenue by SKU in this period.";

export const KEHE_PRODUCT_TYPE_TIP =
  "KEHE #K- line-item revenue in this period, grouped into product families.";

export const KEHE_INDUSTRY_TIP =
  "KEHE through revenue and location counts by the retailer HubSpot industry type in this period. The count is LOCATIONS, not parent accounts.";

export const KEHE_NEW_RETAILERS_TIP =
  "Retailers whose first KEHE #K- ship date falls in this period. The list shows up to 40 names.";

export const DSD_TOTAL_TIP =
  "HubSpot #B- invoice revenue in this period to companies whose industry is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor. The chart uses those sales-to orders by ship date.";

export const DSD_THROUGH_TIP =
  "HubSpot #DSD- sales through DSD partners to retailers in this period. A partner filter, when set, limits this through revenue.";

export const DSD_LOCATIONS_TIP =
  "Distinct retailer companies with a DSD #DSD- order in this period. A partner filter limits the count when one partner is selected.";

export const DSD_ACCOUNTS_TIP =
  "Distinct parent companies among those DSD through retailers in this period.";

export const DSD_TERRITORY_TIP =
  "HubSpot companies whose Industry Type is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor, and whose Type is Active Distributor. A pin is the Census match for that company's HubSpot street, city, state, and postal code. A company with no match stays in the list and is not pinned. Distributor Territory shades a whole state, the named counties, or a circle around a greater-city area. A shared state is filled more lightly. Hover a pin or a shaded territory for industry type, sales to, sales through, locations served (all time), first order date, and SKUs. First order date is the date of the first paid order from Leilo to that distributor. SKUs are sales through when the partner has through lines, otherwise the SKUs on that distributor's orders from Leilo. This map is coverage, not period revenue.";

export const DSD_REVENUE_TREND_TIP =
  "Sales through DSD partners to retailers by ship date in this period.";

export const DSD_RETAILERS_TIP =
  "Distinct DSD through store companies or parent accounts in each bucket. The period total counts each one once for the whole period.";

export const DSD_LEADERS_TIP =
  "DSD through revenue in this period, highest first. Locations are each store. Accounts roll stores up to the HubSpot parent. On Accounts, average monthly revenue per location is the average of the account's locations' monthly revenue in this channel, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year in the channel, its revenue ÷ months since its first order there. Locations under 60 days are left out and counted as too early. % of total revenue is the row's share of revenue across Direct, KEHE, DSD and UNFI in the same period and region. % of channel revenue is its share of all DSD revenue in the period and region. With one partner picked, the channel is still every DSD partner. On All time, the list and both shares cover the last 35 months.";

export const DSD_SALES_TO_TREND_TIP =
  "Sales to DSD partners by ship date in this period. These are HubSpot invoices to Regional, Independent, or Smoke Shop Cash and Carry/Distributor companies. Each month stacks those partner invoices. Hover a month to see which distributors ordered and how much. A distributor filter keeps only that partner.";

export const DSD_SKU_TIP =
  "DSD through line-item revenue by SKU in this period.";

export const DSD_PRODUCT_TYPE_TIP =
  "DSD through line-item revenue in this period, grouped into product families.";

export const DSD_INDUSTRY_TIP =
  "DSD through revenue and location counts by the retailer HubSpot industry type in this period. The count is LOCATIONS, not parent accounts.";

export const DSD_INTAKE_TIP =
  "How each DSD partner file is collected. This is a reference list, not a period revenue total.";

export const UNFI_TOTAL_TIP =
  "HubSpot #B- invoice revenue to UNFI companies in this period and region. The chart uses those sales-to orders by ship date.";

export const UNFI_THROUGH_TIP =
  "HubSpot #U- sales through UNFI to retailers in this period. These orders are not added to Sales Overview total revenue.";

export const UNFI_REVENUE_TREND_TIP =
  "Sales through UNFI to retailers by ship date in this period.";

export const UNFI_SALES_TO_TREND_TIP =
  "Sales to UNFI by ship date in this period. These are HubSpot #B- invoices to companies whose name contains UNFI. Each month stacks those invoices by the ship-to DC. Hover a month to see which DCs were invoiced and how much.";

export const UNFI_LEADERS_TIP =
  "UNFI #U- revenue in this period, highest first. Locations are each store. Accounts roll stores up to the HubSpot parent. On Accounts, average monthly revenue per location is the average of the account's locations' monthly revenue in this channel, as of the period's end: the last 12 full months ÷ 12, or, for a location under a year in the channel, its revenue ÷ months since its first order there. Locations under 60 days are left out and counted as too early. % of total revenue is the row's share of revenue across Direct, KEHE, DSD and UNFI in the same period and region. % of channel revenue is its share of all UNFI revenue in the period and region. On All time, the list and both shares cover the last 35 months.";

export const UNFI_LOCATIONS_TIP =
  "Distinct retailer companies with a UNFI #U- order in this period.";

export const UNFI_ACCOUNTS_TIP =
  "Distinct parent companies among UNFI through retailers in this period.";

export const UNFI_SKUS_TIP =
  "Distinct SKUs shipped on UNFI #U- orders in this period.";

export const UNFI_RETAILERS_TIP =
  "Distinct UNFI through store companies or parent accounts in each bucket. The period total counts each one once for the whole period.";

export const UNFI_SKU_TIP =
  "UNFI #U- line-item revenue by SKU in this period.";

export const UNFI_PRODUCT_TYPE_TIP =
  "UNFI #U- line-item revenue in this period, grouped into product families.";

export const UNFI_INDUSTRY_TIP =
  "UNFI through revenue and location counts by the retailer HubSpot industry type in this period. The count is LOCATIONS, not parent accounts.";

export const FILL_RATE_TIP =
  "Dollars shipped divided by dollars ordered on HubSpot #K- orders. An order needs a report week and product ordered above $0. Weeks that shipped $0 stay in the total.";

export function fillHeadlineTip(label: string) {
  if (label === "Latest week") return `${FILL_RATE_TIP} Latest week is the newest KEHE report week on file.`;
  if (label === "Last 13 weeks") return `${FILL_RATE_TIP} Last 13 weeks uses the 13 newest report weeks on file.`;
  if (label === "Year to date") return `${FILL_RATE_TIP} Year to date starts January 1 of the current year and ends on the latest report week.`;
  return `${FILL_RATE_TIP} All time uses every KEHE report week on file.`;
}

export const FILL_WEEKLY_TIP =
  "Fill rate for each KEHE report week in the selected period. Each point is dollars shipped divided by dollars ordered that week.";

export const FILL_CHAIN_TIP =
  "Fill rate in this period rolled up to the parent or chain name. Parent company rows are left out so a chain is not counted twice.";

export const FILL_INDUSTRY_TIP =
  "Fill rate in this period grouped by the store HubSpot industry type. A blank type is Needs a type.";

export const FILL_REP_TIP =
  "Fill rate in this period grouped by sales territory: California, Southeast, and all other states. A blank owner is Unassigned.";

export const FILL_STATE_TIP =
  "Fill rate in this period grouped by the store state, lowest fill rate first. A blank state is Unknown.";

export const FILL_LOWEST_TIP =
  "Stores that ordered at least $100 in this period, lowest fill rate first.";

export const FILL_STREAK_TIP =
  "Stores with two KEHE report weeks in this period that shipped $0, and those zero weeks are 8 days apart or less.";

export const FILL_STORE_TIP =
  "Weekly dollars ordered, dollars shipped, and fill rate for this store in the selected period.";

export const FILL_STOCK_TIP =
  "Latest KEHE Stock Status pull. The DC Coverage Grid is the default view. Chart, table, and the DC Coverage Grid color each SKU by weeks on hand plus weeks on purchase order. View by DC and View by SKU stack those two week counts. No movement is units on hand with 0 weeks on hand and 0 weeks on PO: KEHE shows no sales for that SKU at that DC. KEHE data error is a row whose Weeks on Hand equals its Quantity On Hand (KEHE copied the quantity), so its weeks are ignored. A SKU missing at a DC shows as inactive.";

export const LEADS_AT_RISK_TIP =
  "HubSpot companies on this channel whose company Type is At Risk Customer. Direct uses Direct orders. KEHE and DSD use sales-through orders. Ranked by period channel revenue. The table shows up to 40 rows.";

export const LEADS_PAST_TIP =
  "HubSpot companies on this channel whose company Type is Past Customer. Ranked by lifetime channel revenue. The table shows up to 40 rows.";

export const LEADS_SHIPPER_TIP =
  "Key, New, and Mature locations in the top 30% by period revenue, either in their industry type or on the channel, that bought cans or kava powders in the past 6 months. The table shows up to 25 rows.";

export const LEADS_UPSELL_TIP =
  "The same high-volume locations when the past-6-month assortment is incomplete for that channel. KEHE and non-kava-bar Direct need all 6 cans and 3 powders. Kava bars need cans plus extract or flakes. DSD needs all 6 cans.";

export const LEADS_NEW_TIP =
  "Parameterized lead lists are not built yet. The preview shows up to 50 synced HubSpot and ZoomInfo prospects.";

export const LEADS_COMPETITOR_TIP =
  "SPINS comparison brands, plus any name added on this card. Store doors come from the competitor door list and follow the name, state, and industry filters.";

export const LEADS_LINKEDIN_TIP =
  "Active HeyReach campaigns and messages sent in the last 14 days. Replies are the latest HeyReach threads shown here.";

export const LEADS_CALLS_TIP =
  "Call counts from Symbo webhooks, grouped by user.";
