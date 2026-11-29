import { stableId } from "@/lib/sources/fields";
import type { PromoEventDraft, PromoMatrixRow, PromoSnapshotDraft } from "@/lib/sources/types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

export const PROMO_CHANNELS = ["all", "kehe", "unfi", "direct", "dsd"] as const;
export type PromoChannelFilter = (typeof PROMO_CHANNELS)[number];
export const PROMO_VIEWS = ["calendar", "agenda", "matrix"] as const;
export type PromoView = (typeof PROMO_VIEWS)[number];

export type PromoMonthRef = { year: number; month: number };

export type PromoQuery = {
  year: number;
  month: number | "all";
  channel: PromoChannelFilter;
  view: PromoView;
};

export function parseMonthLabel(label: string) {
  const match = label.trim().match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4})$/i);
  if (!match) return null;
  return {
    month: MONTHS.indexOf(match[1].slice(0, 3).toLowerCase() as (typeof MONTHS)[number]) + 1,
    year: Number(match[2]),
    label: label.trim(),
  };
}

export function inferPromoStatus(text: string) {
  const lower = text.toLowerCase();
  if (lower.includes("cancelled") || lower.includes("canceled") || lower.includes("deleted")) return "cancelled";
  if (/\bhold\b/.test(lower)) return "hold";
  if (lower.includes("submitted") || lower.includes("to be entered")) return "submitted";
  if (/\b(planned|proposed|pitched|tbd)\b/.test(lower)) return "planned";
  return "active";
}

export function inferChannel(distributor: string, accountType: string) {
  const source = distributor.toLowerCase();
  const type = accountType.toLowerCase();
  if (/\bmexcor\b|\blad\b|\bdsd\b/.test(source)) return "DSD";
  if (type.includes("online") || source === "direct" || source.startsWith("direct")) return "Direct";
  const kehe = /kehe|ke he/.test(source);
  const unfi = /unfi/.test(source);
  if (kehe && unfi) return "KEHE/UNFI";
  if (unfi) return "UNFI";
  if (kehe) return "KEHE";
  return "Other";
}

export function channelMatches(channel: string, filter: PromoChannelFilter) {
  if (filter === "all") return true;
  const value = channel.toLowerCase();
  if (filter === "kehe") return value.includes("kehe");
  if (filter === "unfi") return value.includes("unfi");
  if (filter === "direct") return value === "direct";
  return value === "dsd";
}

export function parseDateRange(text: string, fallbackYear: number) {
  const full = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (full) return { start: ymd(full[1], full[2], full[3]), end: ymd(full[4], full[5], full[6]) };
  const endYear = text.match(/(\d{1,2})\/(\d{1,2})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (endYear) {
    const end = ymd(endYear[3], endYear[4], endYear[5]);
    let start = ymd(endYear[1], endYear[2], endYear[5]);
    if (start > end) start = ymd(endYear[1], endYear[2], String(Number(end.slice(0, 4)) - 1));
    return { start, end };
  }
  const bare = text.match(/(\d{1,2})\/(\d{1,2})\s*[-–]\s*(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (bare) {
    let start = ymd(bare[1], bare[2], String(fallbackYear));
    let end = ymd(bare[3], bare[4], String(fallbackYear));
    if (start > end) end = ymd(bare[3], bare[4], String(fallbackYear + 1));
    return { start, end };
  }
  return { start: null, end: null };
}

export function parsePromoCalendarTable(rows: string[][]) {
  const headerIndex = rows.findIndex((row) => cell(row, 0).toLowerCase() === "account" && row.some((value) => parseMonthLabel(value)));
  if (headerIndex < 0) throw new Error("That file is not a promotion calendar. Expected Account and month columns.");
  const header = rows[headerIndex];
  const months = header
    .map((label, index) => ({ index, parsed: parseMonthLabel(label) }))
    .filter((column): column is { index: number; parsed: { year: number; month: number; label: string } } => Boolean(column.parsed));
  const notesIndex = header.findIndex((label, index) => index > 2 && !parseMonthLabel(label) && label.trim());
  const title = rows.slice(0, headerIndex).map((row) => cell(row, 0)).find((value) => value) ?? "Promotion calendar";
  const sourceNote =
    rows
      .slice(0, headerIndex)
      .map((row) => row.map((value) => value.trim()).filter(Boolean).join(" "))
      .find((value) => value.length > 40 && !/^account\b/i.test(value)) ?? "";

  const events: PromoEventDraft[] = [];
  const matrixRows: PromoMatrixRow[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const account = cell(row, 0);
    if (/^legend$/i.test(account)) break;
    const accountType = cell(row, 1);
    const distributor = cell(row, 2);
    const notes = notesIndex >= 0 ? cell(row, notesIndex) : "";
    const cells = months.map((column) => cell(row, column.index));
    if (!account && !accountType && !distributor && cells.every((value) => !value)) {
      if (matrixRows.length > 0) break;
      continue;
    }
    if (!account) continue;
    const channel = inferChannel(distributor, accountType);
    const rowOrder = matrixRows.length;
    matrixRows.push({
      account,
      accountType,
      distributor,
      channel,
      notes: notes || null,
      cells,
    });
    months.forEach((column, index) => {
      const summary = cells[index];
      if (!summary) return;
      const dates = parseDateRange(summary, column.parsed.year);
      events.push({
        eventKey: stableId([account, String(rowOrder), String(column.parsed.year), String(column.parsed.month), summary.trim().toLowerCase()]),
        account,
        accountType: accountType || null,
        distributor: distributor || null,
        channel,
        year: column.parsed.year,
        month: column.parsed.month,
        monthLabel: column.parsed.label,
        summary,
        status: inferPromoStatus(summary),
        startDate: dates.start,
        endDate: dates.end,
        rowOrder,
        notes: notes || null,
      });
    });
  }
  const snapshot: PromoSnapshotDraft = {
    title,
    sourceNote,
    months: months.map((column) => column.parsed.label),
    rows: matrixRows,
  };
  return { events, snapshot };
}

export function parsePromoQuery(input: Record<string, string | string[] | undefined>, today = new Date()): PromoQuery {
  const year = numberIn(one(input.year), 2020, 2035, today.getFullYear());
  const monthText = one(input.month);
  const channel = oneOf(one(input.channel), PROMO_CHANNELS, "all");
  const view = oneOf(one(input.view), PROMO_VIEWS, "calendar");
  const month: number | "all" = monthText === "all" ? "all" : numberIn(monthText, 1, 12, today.getMonth() + 1);
  return { year, month, channel, view };
}

export const PROMO_SHEET_LINES = [
  { id: "start", label: "Start date" },
  { id: "end", label: "End date" },
  { id: "scan", label: "Scan / unit $" },
  { id: "fees", label: "Fees" },
] as const;

export type PromoSheetLine = (typeof PROMO_SHEET_LINES)[number]["id"];

export type PromoSheetCell = {
  text: string;
  status: string | null;
};

export type PromoSheetAccount = {
  key: string;
  account: string;
  distributor: string;
  notes: string | null;
  months: Record<PromoSheetLine, PromoSheetCell>[];
};

type SheetEvent = {
  eventKey: string;
  account: string;
  distributor: string | null;
  channel: string;
  year: number;
  month: number;
  summary: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
};

/** Year grid in the promotion-sheet shape: four lines per account, one column per month. */
export function buildPromoYearSheet(input: {
  year: number;
  channel: PromoChannelFilter;
  months: string[];
  rows: PromoMatrixRow[];
  events: SheetEvent[];
}): PromoSheetAccount[] {
  const monthIndex = new Map<number, number>();
  input.months.forEach((label, index) => {
    const parsed = parseMonthLabel(label);
    if (parsed?.year === input.year) monthIndex.set(parsed.month, index);
  });

  const used = new Set<string>();
  const accounts: PromoSheetAccount[] = [];

  for (const row of input.rows) {
    if (!channelMatches(row.channel, input.channel)) continue;
    const block = emptyMonths();
    let filled = false;
    for (let month = 1; month <= 12; month += 1) {
      const cellIndex = monthIndex.get(month);
      const cell = cellIndex == null ? "" : (row.cells[cellIndex] ?? "").trim();
      const matched = input.events.filter((event) => {
        if (used.has(event.eventKey)) return false;
        if (event.account !== row.account || event.year !== input.year || event.month !== month) return false;
        if (!cell) return false;
        return event.summary === cell || cell.includes(event.summary);
      });
      for (const event of matched) used.add(event.eventKey);
      const text = cell || matched.map((event) => event.summary).filter(Boolean).join("; ");
      if (!text && matched.length === 0) continue;
      filled = true;
      writeMonth(block, month, text, matched, input.year);
    }
    if (!filled && !row.notes) continue;
    if (!filled) continue;
    accounts.push({
      key: `${row.account}:${accounts.length}`,
      account: row.account,
      distributor: row.distributor,
      notes: row.notes,
      months: block,
    });
  }

  const leftovers = new Map<string, SheetEvent[]>();
  for (const event of input.events) {
    if (used.has(event.eventKey) || event.year !== input.year) continue;
    if (!channelMatches(event.channel, input.channel)) continue;
    const bucket = leftovers.get(event.account) ?? [];
    bucket.push(event);
    leftovers.set(event.account, bucket);
  }
  for (const [account, events] of leftovers) {
    const block = emptyMonths();
    for (let month = 1; month <= 12; month += 1) {
      const matched = events.filter((event) => event.month === month);
      if (matched.length === 0) continue;
      const text = matched.map((event) => event.summary).filter(Boolean).join("; ");
      writeMonth(block, month, text, matched, input.year);
    }
    accounts.push({
      key: `${account}:extra:${accounts.length}`,
      account,
      distributor: events.find((event) => event.distributor)?.distributor ?? "",
      notes: null,
      months: block,
    });
  }

  return accounts;
}

export function splitPromoAndFees(summary: string) {
  const clauses = summary
    .split(/\s*(?:\||;|\s\+\s)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const fees: string[] = [];
  const promo: string[] = [];
  for (const clause of clauses) {
    if (/\bfees?\b|slotting/i.test(clause)) fees.push(clause);
    else promo.push(clause);
  }
  return { promo: promo.join(" + "), fees: fees.join(" + ") };
}

export function formatSheetDate(iso: string) {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  return `${Number(match[2])}/${Number(match[3])}/${match[1]}`;
}

export function promoMonthPair(year: number, startMonth: number): [PromoMonthRef, PromoMonthRef] {
  if (startMonth >= 12) return [{ year, month: 12 }, { year: year + 1, month: 1 }];
  return [{ year, month: startMonth }, { year, month: startMonth + 1 }];
}

export function shiftPromoWindow(year: number, startMonth: number, deltaMonths: number): PromoMonthRef {
  const anchor = year * 12 + (startMonth - 1) + deltaMonths;
  return { year: Math.floor(anchor / 12), month: (anchor % 12) + 1 };
}

export function promoPairTitle(left: PromoMonthRef, right: PromoMonthRef) {
  if (left.year === right.year) {
    return `${monthName(left.month)} – ${monthName(right.month)} ${left.year}`;
  }
  return `${monthName(left.month)} ${left.year} – ${monthName(right.month)} ${right.year}`;
}

export function calendarStartMonth(query: PromoQuery, today = new Date()) {
  if (typeof query.month === "number") return { year: query.year, month: query.month };
  return { year: query.year, month: today.getMonth() + 1 };
}

export function promoEventsInWindow(
  events: { eventKey: string; channel: string; monthLabel: string; startDate: string | null; endDate: string | null; status: string }[],
  query: PromoQuery,
  today = new Date(),
) {
  const start = calendarStartMonth(query, today);
  const [left, right] = promoMonthPair(start.year, start.month);
  const inRef = (ref: PromoMonthRef, event: (typeof events)[number]) => {
    if (event.startDate && event.endDate) {
      const needle = `${ref.year}-${String(ref.month).padStart(2, "0")}`;
      return event.startDate.slice(0, 7) <= needle && needle <= event.endDate.slice(0, 7);
    }
    const parsed = parseMonthLabel(event.monthLabel);
    return parsed?.year === ref.year && parsed?.month === ref.month;
  };
  const visible = events.filter((event) => inRef(left, event) || inRef(right, event));
  return {
    shown: visible.length,
    cancelled: visible.filter((event) => event.status === "cancelled").length,
    kehe: visible.filter((event) => event.channel.toLowerCase().includes("kehe")).length,
    unfi: visible.filter((event) => event.channel.toLowerCase().includes("unfi")).length,
  };
}

export function promoQueryString(query: PromoQuery, patch: Partial<PromoQuery> = {}, today = new Date()) {
  const next: PromoQuery = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.year !== today.getFullYear()) params.set("year", String(next.year));
  const defaultMonth = today.getMonth() + 1;
  if (next.month === "all" || next.month !== defaultMonth) params.set("month", String(next.month));
  if (next.channel !== "all") params.set("channel", next.channel);
  if (next.view !== "calendar") params.set("view", next.view);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function monthName(month: number) {
  return ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month - 1] ?? String(month);
}

function ymd(month: string, day: string, year: string) {
  const fullYear = year.length === 2 ? `20${year}` : year;
  return `${fullYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function cell(row: string[], index: number) {
  return (row[index] ?? "").replace(/\s+/g, " ").trim();
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T) {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function numberIn(value: string, min: number, max: number, fallback: number) {
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < min || amount > max) return fallback;
  return amount;
}

function emptyMonths(): Record<PromoSheetLine, PromoSheetCell>[] {
  return Array.from({ length: 12 }, () => ({
    start: blankCell(),
    end: blankCell(),
    scan: blankCell(),
    fees: blankCell(),
  }));
}

function blankCell(): PromoSheetCell {
  return { text: "", status: null };
}

function writeMonth(
  block: Record<PromoSheetLine, PromoSheetCell>[],
  month: number,
  text: string,
  events: SheetEvent[],
  year: number,
) {
  const { promo, fees } = splitPromoAndFees(text);
  const status = events[0]?.status ?? (text ? inferPromoStatus(text) : null);
  const parsed = events.length === 0 ? parseDateRange(text, year) : { start: null, end: null };
  const starts = unique(events.map((event) => event.startDate).filter((value): value is string => Boolean(value)));
  const ends = unique(events.map((event) => event.endDate).filter((value): value is string => Boolean(value)));
  if (starts.length === 0 && parsed.start) starts.push(parsed.start);
  if (ends.length === 0 && parsed.end) ends.push(parsed.end);
  paint(block, month, "scan", promo, status);
  paint(block, month, "fees", fees, status);
  for (const iso of starts) paint(block, dateMonth(iso, year, month), "start", formatSheetDate(iso), status);
  for (const iso of ends) paint(block, dateMonth(iso, year, month), "end", formatSheetDate(iso), status);
}

function dateMonth(iso: string, year: number, fallback: number) {
  const match = iso.match(/^(\d{4})-(\d{2})-/);
  if (!match || Number(match[1]) !== year) return fallback;
  return Number(match[2]);
}

function paint(
  block: Record<PromoSheetLine, PromoSheetCell>[],
  month: number,
  line: PromoSheetLine,
  text: string,
  status: string | null,
) {
  if (!text || month < 1 || month > 12) return;
  const cell = block[month - 1][line];
  cell.text = cell.text ? `${cell.text}; ${text}` : text;
  cell.status = cell.status ?? status;
}

function unique(values: string[]) {
  return [...new Set(values)];
}
