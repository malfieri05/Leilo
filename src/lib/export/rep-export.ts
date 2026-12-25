import { REP_ACTIVITY_DAYS, REP_NO_CONTACT_DAYS } from "@/config/sales-reps";
import { buysThroughLabel } from "@/components/directory/format";
import { DIRECTORY_STATUS_LABELS } from "@/lib/directory/types";
import { REORDER_EXPORT_COLUMNS, reorderExportRow } from "@/lib/export/reorder-export";
import type { ExportColumn, ExportSheet } from "@/lib/export/types";
import { POD_KINDS, POD_KIND_LABELS } from "@/lib/pods/events";
import { NO_OWNER } from "@/lib/reorder/model";
import { HIDE_KIND_LABELS, type HiddenRow } from "@/lib/reps/hidden";
import { changePct, daysBetween, type RepAccount, type RepListKey, type RepLocation, type RepNumbers, type TopRow } from "@/lib/reps/model";
import { loadMyAccounts } from "@/lib/reps/view";

/** Percent cells hold a fraction: 0.085 is written as 8.5%. */
const fraction = (value: number | null) => (value == null ? null : value / 100);

function repColumns(period: string): ExportColumn[] {
  return [
    { key: "owner", header: "Rep", kind: "text" },
    { key: "revenue", header: `${period} revenue`, kind: "money" },
    { key: "prior", header: "Last year revenue", kind: "money" },
    { key: "change", header: "vs last year", kind: "percent" },
    { key: "accounts", header: "Accounts", kind: "number" },
    { key: "locations", header: "Locations", kind: "number" },
    { key: "newLocations", header: "New locations", kind: "number" },
    ...POD_KINDS.flatMap((kind): ExportColumn[] => [
      { key: `${kind}Gained`, header: `${POD_KIND_LABELS[kind]} PODs gained`, kind: "number" },
      { key: `${kind}Lost`, header: `${POD_KIND_LABELS[kind]} PODs lost`, kind: "number" },
    ]),
    { key: "overdue", header: "Overdue locations", kind: "number" },
    { key: "activities", header: `Activities, ${REP_ACTIVITY_DAYS} days`, kind: "number" },
    { key: "noContact", header: `Accounts with no contact in ${REP_NO_CONTACT_DAYS}+ days`, kind: "number" },
  ];
}

function repRow(row: RepNumbers) {
  return {
    ...Object.fromEntries(
      POD_KINDS.flatMap((kind) => [
        [`${kind}Gained`, row.pods[kind].gained],
        [`${kind}Lost`, row.pods[kind].lost],
      ]),
    ),
    owner: row.owner,
    revenue: row.revenue,
    prior: row.prior,
    change: fraction(changePct(row.revenue, row.prior)),
    accounts: row.accounts,
    locations: row.locations,
    newLocations: row.newLocations,
    overdue: row.overdue,
    activities: row.activities,
    noContact: row.noContact,
  };
}

function locationSheet(name: string, rows: RepLocation[], period: string, asOf: string): ExportSheet {
  return {
    name,
    columns: [
      { key: "name", header: "Location", kind: "text" },
      { key: "account", header: "Account", kind: "text" },
      { key: "state", header: "State", kind: "text" },
      { key: "owner", header: "Owner", kind: "text" },
      { key: "status", header: "Status", kind: "text" },
      { key: "channel", header: "Channel", kind: "text" },
      { key: "firstOrder", header: "First order", kind: "date" },
      { key: "lastOrder", header: "Last order", kind: "date" },
      { key: "days", header: "Days since last order", kind: "number" },
      { key: "revenue", header: `${period} revenue`, kind: "money" },
      { key: "runRate", header: "Avg monthly revenue", kind: "money" },
      { key: "tooEarly", header: "Too early (under 60 days)", kind: "text" },
      { key: "lifetime", header: "Lifetime revenue", kind: "money" },
    ],
    rows: rows.map((row) => ({
      name: row.name,
      account: row.hasParent ? row.accountName : "Stands alone",
      state: row.state,
      owner: row.owner ?? NO_OWNER,
      status: row.status ? DIRECTORY_STATUS_LABELS[row.status] : null,
      channel: buysThroughLabel(row.buys),
      firstOrder: row.firstOrder,
      lifetime: row.lifetime,
      lastOrder: row.lastOrder,
      days: row.lastOrder ? daysBetween(row.lastOrder, asOf) : null,
      revenue: row.revenue,
      runRate: row.runRate,
      tooEarly: row.runRateTooEarly ? "Yes" : null,
    })),
  };
}

function contactSheet(rows: RepAccount[], period: string, today: string): ExportSheet {
  return {
    name: "Accounts with no recent contact",
    columns: [
      { key: "name", header: "Account", kind: "text" },
      { key: "owner", header: "Owner", kind: "text" },
      { key: "status", header: "Status", kind: "text" },
      { key: "channel", header: "Channel", kind: "text" },
      { key: "locations", header: "Locations", kind: "number" },
      { key: "lastContact", header: "Last contact", kind: "date" },
      { key: "days", header: "Days since contact", kind: "number" },
      { key: "lastOrder", header: "Last order", kind: "date" },
      { key: "revenue", header: `${period} revenue`, kind: "money" },
      { key: "runRate", header: "Avg monthly revenue", kind: "money" },
      { key: "tooEarly", header: "Too early (under 60 days)", kind: "text" },
    ],
    rows: rows.map((row) => ({
      name: row.name,
      owner: row.owner ?? NO_OWNER,
      status: row.status ? DIRECTORY_STATUS_LABELS[row.status] : null,
      channel: buysThroughLabel(row.buys),
      locations: row.locations,
      lastContact: row.lastContact,
      days: row.lastContact ? daysBetween(row.lastContact, today) : null,
      lastOrder: row.lastOrder,
      revenue: row.revenue,
      runRate: row.runRate,
      tooEarly: row.runRateTooEarly ? "Yes" : null,
    })),
  };
}

function topSheet(name: string, rows: TopRow[], revenue: number, period: string): ExportSheet {
  return {
    name,
    columns: [
      { key: "rank", header: "Rank", kind: "number" },
      { key: "name", header: name === "Top accounts" ? "Account" : "Location", kind: "text" },
      { key: "channel", header: "Channel", kind: "text" },
      { key: "revenue", header: `${period} revenue`, kind: "money" },
      { key: "prior", header: "Last year revenue", kind: "money" },
      { key: "change", header: "vs last year", kind: "percent" },
      { key: "share", header: "Share of revenue", kind: "percent" },
      { key: "lastOrder", header: "Last order", kind: "date" },
      { key: "canPods", header: "Can PODs", kind: "number" },
    ],
    rows: rows.map((row, index) => ({
      rank: index + 1,
      name: row.name,
      channel: buysThroughLabel(row.buys),
      revenue: row.revenue,
      prior: row.prior,
      change: fraction(changePct(row.revenue, row.prior)),
      share: revenue > 0 ? row.revenue / revenue : null,
      lastOrder: row.lastOrder,
      // Cans were bought, but the report left out the flavors: unknown, not zero.
      canPods: row.canPods === 0 && row.cansUnreported ? null : row.canPods,
    })),
  };
}

function hiddenSheet(rows: readonly HiddenRow[]): ExportSheet {
  return {
    name: "Hidden from my lists",
    columns: [
      { key: "name", header: "Name", kind: "text" },
      { key: "kind", header: "Hidden as", kind: "text" },
      { key: "state", header: "State", kind: "text" },
      { key: "owner", header: "Owner", kind: "text" },
      { key: "channel", header: "Channel", kind: "text" },
      { key: "reason", header: "Reason", kind: "text" },
      { key: "hiddenOn", header: "Hidden on", kind: "date" },
    ],
    rows: rows.map((row) => ({
      name: row.name,
      kind: HIDE_KIND_LABELS[row.kind],
      state: row.state,
      owner: row.owner ?? NO_OWNER,
      channel: row.buys ? buysThroughLabel(row.buys) : null,
      reason: row.reason,
      hiddenOn: row.hiddenOn,
    })),
  };
}

/** The scorecard and the lists, or only the list that is open. Every matching row, not just the page shown. */
export async function repSheets(
  input: Record<string, string>,
): Promise<{ ok: true; sheets: ExportSheet[] } | { ok: false; message: string }> {
  const view = await loadMyAccounts(input);
  if (view.state === "no-database") return { ok: false, message: "The database is not connected." };
  if (view.state === "error") return { ok: false, message: view.message };
  const { lists, scope, open } = view;
  const period = scope.periodLabel;
  const sheets: Record<RepListKey, ExportSheet> = {
    overdue: { name: "Overdue reorders", columns: [...REORDER_EXPORT_COLUMNS, { key: "lifetime", header: "Lifetime revenue", kind: "money" }],
      rows: lists.overdue.map((row) => ({ ...reorderExportRow(row), lifetime: row.lifetime })),
    },
    risk: locationSheet("At-risk locations", lists.atRisk, period, scope.asOf),
    new: locationSheet("Newest locations", lists.newest, period, scope.asOf),
    contact: contactSheet(lists.noContact, period, scope.today),
    hidden: hiddenSheet(view.hidden ?? []),
  };
  if (open) return { ok: true, sheets: [sheets[open]] };
  const top = [
    topSheet("Top locations", view.top.locations, view.numbers.revenue, period),
    topSheet("Top accounts", view.top.accounts, view.numbers.revenue, period),
  ];
  // The page shows "(n hidden)" on these two; the file says it in a note.
  const { overdue: hiddenOverdue, newLocations: hiddenNew } = view.left;
  const note =
    !view.table && (hiddenOverdue || hiddenNew)
      ? `Hidden from this list and not counted: ${hiddenOverdue} overdue, ${hiddenNew} new locations.`
      : null;
  const scorecard: ExportSheet = {
    name: "Scorecard",
    columns: note ? [...repColumns(period), { key: "note", header: "Note", kind: "text" }] : repColumns(period),
    rows: view.table ? [...view.table.rows, { ...view.table.total, owner: "Total" }].map(repRow) : [{ ...repRow(view.numbers), note }],
  };
  // The hidden list, with its private reasons, downloads only from the Hidden view.
  return { ok: true, sheets: [scorecard, ...top, sheets.overdue, sheets.risk, sheets.new, sheets.contact] };
}
