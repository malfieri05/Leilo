import { dsdPartnerBySlug } from "@/config/dsd-partners";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { loadNewCustomerSnapshot } from "@/lib/new-customers/load";
import {
  NO_INDUSTRY_LABEL,
  NO_OWNER,
  boughtText,
  ncView,
  parseNcFilters,
  type NewChannelRow,
  type NewCustomerRow,
} from "@/lib/new-customers/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

const partnerLabel = (slug: string | null) => (slug ? (dsdPartnerBySlug(slug)?.label ?? slug) : null);

export const NEW_CUSTOMER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "name", header: "Location", kind: "text" },
  { key: "account", header: "Parent account", kind: "text" },
  { key: "channel", header: "First order channel", kind: "text" },
  { key: "partner", header: "DSD partner", kind: "text" },
  { key: "owner", header: "Owner", kind: "text" },
  { key: "industry", header: "Industry Type", kind: "text" },
  { key: "city", header: "City", kind: "text" },
  { key: "state", header: "State", kind: "text" },
  { key: "firstDate", header: "First order", kind: "date" },
  { key: "daysAgo", header: "Days ago", kind: "number" },
  { key: "firstAmount", header: "First order amount", kind: "money" },
  { key: "bought", header: "Bought in first order", kind: "text" },
  { key: "reordered", header: "Reordered?", kind: "text" },
  { key: "secondDate", header: "Second order", kind: "date" },
  { key: "ordersSince", header: "Orders since", kind: "number" },
  { key: "revenueSince", header: "Revenue since", kind: "money" },
  { key: "runRate", header: "Avg monthly revenue", kind: "money" },
  { key: "tooEarly", header: "Too early (under 60 days)", kind: "text" },
  { key: "lastDate", header: "Most recent order", kind: "date" },
];

export function newCustomerExportRow(row: NewCustomerRow) {
  return {
    name: row.name,
    account: row.hasParent ? row.accountName : "Stands alone",
    channel: row.channel,
    partner: partnerLabel(row.partner),
    owner: row.owner ?? NO_OWNER,
    industry: row.industry ?? NO_INDUSTRY_LABEL,
    city: row.city,
    state: row.state,
    firstDate: row.firstDate,
    daysAgo: row.daysAgo,
    firstAmount: row.firstAmount,
    bought: boughtText(row.bought),
    reordered: row.secondDate ? "Yes" : "No",
    secondDate: row.secondDate,
    ordersSince: row.ordersSince,
    revenueSince: row.revenueSince,
    runRate: row.runRate?.monthly ?? null,
    tooEarly: row.runRate?.tooEarly ? "Yes" : "No",
    lastDate: row.lastDate,
  };
}

export const NEW_CHANNEL_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "name", header: "Location", kind: "text" },
  { key: "account", header: "Parent account", kind: "text" },
  { key: "existing", header: "Existing channels", kind: "text" },
  { key: "existingSince", header: "Existing channels since", kind: "text" },
  { key: "channel", header: "New channel", kind: "text" },
  { key: "partner", header: "DSD partner", kind: "text" },
  { key: "firstDate", header: "First order in new channel", kind: "date" },
  { key: "firstAmount", header: "Amount", kind: "money" },
  { key: "bought", header: "Bought", kind: "text" },
  { key: "reordered", header: "Reordered in new channel?", kind: "text" },
  { key: "secondDate", header: "Second order in new channel", kind: "date" },
  { key: "owner", header: "Owner", kind: "text" },
  { key: "industry", header: "Industry Type", kind: "text" },
  { key: "city", header: "City", kind: "text" },
  { key: "state", header: "State", kind: "text" },
];

export function newChannelExportRow(row: NewChannelRow) {
  return {
    name: row.name,
    account: row.hasParent ? row.accountName : "Stands alone",
    existing: row.existing.map((entry) => entry.channel).join(", "),
    existingSince: row.existing.map((entry) => `${entry.channel} ${entry.firstDate}`).join(", "),
    channel: row.channel,
    partner: partnerLabel(row.partner),
    firstDate: row.firstDate,
    firstAmount: row.firstAmount,
    bought: boughtText(row.bought),
    reordered: row.secondDate ? "Yes" : "No",
    secondDate: row.secondDate,
    owner: row.owner ?? NO_OWNER,
    industry: row.industry ?? NO_INDUSTRY_LABEL,
    city: row.city,
    state: row.state,
  };
}

/** Both lists, with every filter on the page. */
export async function newCustomerSheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const result = await loadNewCustomerSnapshot(todayIso());
  if (result.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (result.state === "error") return { ok: false, message: result.message };
  const view = ncView(result.data, parseNcFilters(input));
  return {
    ok: true,
    sheets: [
      { name: "New customers", columns: NEW_CUSTOMER_EXPORT_COLUMNS, rows: view.newCustomers.map(newCustomerExportRow) },
      { name: "New to a channel", columns: NEW_CHANNEL_EXPORT_COLUMNS, rows: view.newChannel.map(newChannelExportRow) },
    ],
  };
}
