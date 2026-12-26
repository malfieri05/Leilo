import type { Lead, WinBack } from "@/lib/lead-finder/report";

/** Columns of the report's tables, shared by the table, its sorting and the CSV. */
export type LeadColumn<T> = {
  key: string;
  label: string;
  /** Null sorts last in both directions. */
  value: (row: T) => string | number | null;
  text: (row: T) => string;
  right?: boolean;
  tip?: string;
};

const count = (value: number | null) => (value == null ? "" : value.toLocaleString("en-US"));
const dollars = (value: number | null) => (value == null ? "" : `$${value.toLocaleString("en-US")}`);
const percent = (value: number | null) => (value == null ? "" : `${Math.round(value)}%`);
const milesText = (value: number | null) => (value == null ? "" : `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString("en-US")} mi`);
const day = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

function column<T>(key: string, label: string, value: (row: T) => string | number | null, text?: (row: T) => string, more: Partial<LeadColumn<T>> = {}): LeadColumn<T> {
  return { key, label, value, text: text ?? ((row) => String(value(row) ?? "")), ...more };
}

/** +15614825256 as (561) 482-5256. Anything else is left as it is. */
export function phoneText(value: string | null) {
  const us = /^\+?1?(\d{3})(\d{3})(\d{4})$/.exec(value?.replace(/[\s().-]/g, "") ?? "");
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : value;
}

/** Only web links, so a bad value in the store data can never become a script link. */
export function webLink(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function licenseText(license: Lead["license"], checked: boolean) {
  if (!checked) return "License not checked";
  if (!license) return "No active license found";
  // The name on the license, so a store shown under someone else's license can be spotted.
  return `Active, ${license.type}, ${license.number}${license.name ? `, ${license.name}` : ""}${license.expires ? `, expires ${day(license.expires)}` : ""}`;
}

type Shared = Pick<Lead, "name" | "address" | "city" | "county" | "phone" | "website" | "license" | "customer" | "partners">;

function shared<T extends Shared>(checked: boolean) {
  return {
    name: column<T>("name", "Store", (row) => row.name),
    address: column<T>("address", "Address", (row) => row.address),
    city: column<T>("city", "City", (row) => row.city),
    county: column<T>("county", "County", (row) => row.county?.replace(/ County$/, "") ?? null),
    phone: column<T>("phone", "Phone", (row) => phoneText(row.phone)),
    website: column<T>("website", "Website", (row) => webLink(row.website)?.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") ?? null),
    customer: column<T>("customer", "Nearest customer", (row) => row.customer?.name ?? null),
    miles: column<T>("miles", "Distance", (row) => row.customer?.miles ?? null, (row) => milesText(row.customer?.miles ?? null), {
      right: true,
      tip: "Straight-line miles to the nearest current customer LOCATION with a map pin on the Retailer Map.",
    }),
    partners: column<T>("partners", "DSD partner", (row) => row.partners.join("; ") || null, (row) => row.partners.join("; ") || "None", {
      tip: "Partners whose area on the DSD map includes this store: a whole state, a county, or within 40 miles of a listed city.",
    }),
    license: column<T>("license", "License", (row) => licenseText(row.license, checked)),
  };
}

/** In the file only: the table already says which state the report is for. */
export const FILE_COLUMNS: LeadColumn<Pick<WinBack, "state" | "zip">>[] = [column("state", "State", (row) => row.state ?? null), column("zip", "ZIP", (row) => row.zip ?? null)];

export function storeColumns(checked: boolean): LeadColumn<Lead>[] {
  const c = shared<Lead>(checked);
  return [
    c.name, c.miles, c.customer, c.address, c.city, c.county, c.phone, c.website,
    column("chain", "Chain?", (row) => (row.chain ? "Chain" : "Independent"), undefined, {
      tip: "Chain means a known brand in the name, or a website or brand shared by 10 or more listings. It is a guess from the listing, not a record of who owns the store.",
    }),
    c.license, c.partners,
  ];
}

export function areaColumns(checked: boolean): LeadColumn<Lead>[] {
  const c = shared<Lead>(checked);
  const number = (key: string, label: string, value: (row: Lead) => number | null, text: (value: number | null) => string, tip?: string) =>
    column<Lead>(key, label, value, (row) => text(value(row)), { right: true, tip });
  return [
    c.name, c.miles, c.city,
    number("income", "Median income", (row) => row.income, dollars, "Median household income of the Census block group the store is in."),
    number("density", "People / sq mi", (row) => row.density, count),
    number("age21", "Age 21–34", (row) => row.age21, percent),
    number("age35", "Age 35–44", (row) => row.age35, percent),
    number("age45", "Age 45–64", (row) => row.age45, percent),
    number("age65", "Age 65+", (row) => row.age65, percent),
    number("married", "Married", (row) => row.married, percent, "People 15 and over who are now married, including separated, in the store's Census tract."),
    number("single", "Never married", (row) => row.single, percent, "People 15 and over who have never married, in the store's Census tract."),
    number("jobs", "Jobs in 1 mi", (row) => row.jobs, count, "Jobs located within 1 mile, whoever lives there."),
    number("gym", "Gym", (row) => row.gym, milesText),
    number("grocery", "Grocery", (row) => row.grocery, milesText),
    number("yoga", "Yoga studio", (row) => row.yoga, milesText),
    number("kava", "Kava bar", (row) => row.kava, milesText),
    number("smoke", "Smoke shop", (row) => row.smoke, milesText, "Miles to the nearest one listed. Blank means none within 50 miles (100 for kava bars)."),
  ];
}

export function possibleColumns(checked: boolean): LeadColumn<Lead>[] {
  return [
    ...storeColumns(checked).slice(0, 1),
    column("maybe", "HubSpot company it may be", (row) => row.maybe?.name ?? null),
    column("maybeType", "HubSpot Type", (row) => row.maybe?.type ?? null, (row) => row.maybe?.type ?? "Blank"),
    ...storeColumns(checked).slice(1),
  ];
}

export function winBackColumns(checked: boolean): LeadColumn<WinBack>[] {
  const c = shared<WinBack>(checked);
  return [
    c.name,
    column("lastOrder", "Last paid order", (row) => row.lastOrder, (row) => day(row.lastOrder) || "None on file"),
    column("listed", "In store data", (row) => (row.listed ? "Listed" : "Not found"), undefined, {
      tip: "Whether the store data lists this store as open. Not found can mean closed, renamed, or missing from the source.",
    }),
    c.miles, c.customer, c.address, c.city, c.county, c.phone, c.website, c.license, c.partners,
  ];
}

export type Sort = { key: string; dir: "asc" | "desc" };

export function sortRows<T>(rows: readonly T[], columns: readonly LeadColumn<T>[], sort: Sort): T[] {
  const by = columns.find((item) => item.key === sort.key);
  if (!by) return [...rows];
  const sign = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row) => ({ row, value: by.value(row) }))
    .sort((a, b) => {
      if (a.value == null || b.value == null) return a.value === b.value ? 0 : a.value == null ? 1 : -1;
      return sign * (typeof a.value === "number" && typeof b.value === "number" ? a.value - b.value : String(a.value).localeCompare(String(b.value), "en-US", { numeric: true, sensitivity: "base" }));
    })
    .map((item) => item.row);
}

/** Names and addresses come from a public source, so nothing in them may run as a spreadsheet formula. */
const plain = (value: string) => {
  // The CSV writer turns the long minus sign into a hyphen and trims, so test the text as it will be written.
  const text = value.replace(/\u2212/g, "-").trim();
  return /^[+-]/.test(text) && !/^[+-][\d.,]+%?$/.test(text) ? `'${text}` : value;
};

/** Every column of a list, whichever ones are on screen. */
export function csvRows<T>(rows: readonly T[], columns: readonly LeadColumn<T>[]): string[][] {
  const unique = columns.filter((item, at) => columns.findIndex((other) => other.key === item.key) === at);
  return [unique.map((item) => item.label), ...rows.map((row) => unique.map((item) => plain(item.text(row))))];
}
