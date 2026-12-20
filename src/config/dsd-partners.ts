/**
 * The one place that says which HubSpot distributor company each DSD order belongs to.
 *
 * HubSpot is correct as it stands. The order property `dsd_partner` uses short labels on purpose (set by the weekly
 * DSD scheduled task), and `hs_source_store` carries the "DSD – <name>" store. We do not match distributors by name
 * text. An order belongs to the row below whose `label` equals its `dsd_partner`, or whose `sourceStore` equals its
 * `hs_source_store`. When one of the two is blank, the other decides. When neither is in this table, the order is
 * listed on the Data issues page as "DSD orders with an unknown partner label".
 *
 * Edit this file to add or change a partner. Nothing here is written to HubSpot.
 */
export type DsdPartnerConfig = {
  /** Short label as it appears in the order property `dsd_partner`. */
  label: string;
  /** Stable key used on `orders.dsd_partner_key` and in the directory. Do not rename once in use. */
  slug: string;
  /** HubSpot company ID of the distributor record that owns this partner's sales through. */
  companyId: string;
  /** `hs_source_store` value on the order. */
  sourceStore: string;
  /** Extra company-level `dsd_distributor` dropdown values that mean this partner. The label always counts. */
  companyValues?: string[];
  /** HubSpot company IDs that roll up into this distributor (shown as one row). */
  childCompanyIds?: string[];
};

export const DSD_PARTNER_CONFIG: DsdPartnerConfig[] = [
  { label: "Alabev", slug: "alabev", companyId: "8740889662", sourceStore: "DSD – Alabev" },
  { label: "Briggs", slug: "briggs", companyId: "34451382448", sourceStore: "DSD – Briggs Distributing" },
  { label: "CCHG", slug: "craft-collective", companyId: "29995347525", sourceStore: "DSD – Craft Collective HomeGrown" },
  { label: "Elite", slug: "elite-brands", companyId: "30301116749", sourceStore: "DSD – Elite Brands" },
  { label: "Gold Coast", slug: "gold-coast", companyId: "13125363335", sourceStore: "DSD – Gold Coast Distribution" },
  { label: "Gusto", slug: "gusto", companyId: "33677965746", sourceStore: "DSD – Gusto Distributing" },
  {
    label: "SMNR",
    slug: "infd",
    // INFD is the parent record. SMNR's own record is its child and rolls into the INFD row.
    companyId: "55864698726",
    sourceStore: "DSD – INFD",
    companyValues: ["INFD"],
    childCompanyIds: ["33677962762"],
  },
  { label: "John Lenore", slug: "john-lenore", companyId: "57248073840", sourceStore: "DSD – John Lenore" },
  { label: "LAD", slug: "lad", companyId: "52706785428", sourceStore: "DSD – LAD" },
  { label: "Mexcor", slug: "mexcor", companyId: "48571245344", sourceStore: "DSD – Mexcor" },
  {
    label: "My Beverage Company",
    slug: "my-beverage",
    companyId: "44952789038",
    sourceStore: "DSD – My Beverage Company",
  },
  { label: "PIB", slug: "premier-island", companyId: "33255740537", sourceStore: "DSD – Premier Island Brokerage" },
  { label: "6th City", slug: "6th-city", companyId: "30355049326", sourceStore: "DSD – Sixth City Distribution" },
  {
    label: "Mission Sales/James Mullen",
    slug: "mission",
    companyId: "51571394435",
    sourceStore: "DSD – Mission Sales/James Mullen",
    // The company-level dropdown stores this partner as "James Mullen".
    companyValues: ["James Mullen"],
  },
];

/** Compare labels and stores ignoring case, dash style and spacing. This is equality, never a name guess. */
export function normalizeDsdText(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

type Lookup = {
  byLabel: Map<string, DsdPartnerConfig>;
  byStore: Map<string, DsdPartnerConfig>;
  byCompanyValue: Map<string, DsdPartnerConfig>;
  byCompanyId: Map<string, DsdPartnerConfig>;
  byChildId: Map<string, DsdPartnerConfig>;
};

function buildLookup(config: DsdPartnerConfig[]): Lookup {
  const lookup: Lookup = {
    byLabel: new Map(),
    byStore: new Map(),
    byCompanyValue: new Map(),
    byCompanyId: new Map(),
    byChildId: new Map(),
  };
  for (const entry of config) {
    lookup.byLabel.set(normalizeDsdText(entry.label), entry);
    lookup.byStore.set(normalizeDsdText(entry.sourceStore), entry);
    lookup.byCompanyValue.set(normalizeDsdText(entry.label), entry);
    for (const value of entry.companyValues ?? []) lookup.byCompanyValue.set(normalizeDsdText(value), entry);
    lookup.byCompanyId.set(entry.companyId, entry);
    for (const child of entry.childCompanyIds ?? []) lookup.byChildId.set(child, entry);
  }
  return lookup;
}

const lookup = buildLookup(DSD_PARTNER_CONFIG);

export type DsdOrderPartnerInput = {
  /** Order property `dsd_partner`. */
  label?: string | null;
  /** Order property `hs_source_store`. */
  sourceStore?: string | null;
  /** Retailer company's `dsd_distributor` dropdown value, used only when the order itself names no partner. */
  companyValue?: string | null;
};

/** The configured partner for one DSD order, or null when the order names none we know. */
export function resolveDsdPartner(input: DsdOrderPartnerInput): DsdPartnerConfig | null {
  const label = normalizeDsdText(input.label);
  const store = normalizeDsdText(input.sourceStore);
  const fromLabel = label ? (lookup.byLabel.get(label) ?? null) : null;
  const fromStore = store ? (lookup.byStore.get(store) ?? null) : null;
  // The label wins. The store decides when the label is blank or not in the table.
  const direct = fromLabel ?? fromStore;
  if (direct) return direct;
  if (label || store) return null;
  const company = normalizeDsdText(input.companyValue);
  return company ? (lookup.byCompanyValue.get(company) ?? null) : null;
}

/** Map a company-level `dsd_distributor` dropdown value to its partner. */
export function resolveDsdCompanyValue(value: string | null | undefined) {
  const key = normalizeDsdText(value);
  return key ? (lookup.byCompanyValue.get(key) ?? null) : null;
}

export function dsdPartnerBySlug(slug: string) {
  return DSD_PARTNER_CONFIG.find((entry) => entry.slug === slug) ?? null;
}

export function dsdPartnerForCompanyId(hubspotId: string | null | undefined) {
  if (!hubspotId) return null;
  return lookup.byCompanyId.get(hubspotId) ?? lookup.byChildId.get(hubspotId) ?? null;
}