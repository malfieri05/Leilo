import { createHash } from "node:crypto";
import type { GoalType, GoalUnit, GoalView, SectionLayout, Territory, TerritoryTag } from "@/lib/goals/model";

/**
 * The goals from docs/goals-2027.md, with the decisions made after it. This only fills the tables the first time: a
 * row that exists is never touched again, so edits on the page stay. Later changes belong on the page, not here.
 */

export type SeedSection = { key: string; view: GoalView; parent?: string; title: string; note?: string; layout?: SectionLayout };
export type SeedGoal = {
  key: string;
  name: string;
  type?: GoalType;
  unit?: GoalUnit;
  metric?: string;
  baseline?: number;
  goal?: number;
  growth?: number;
  quarters?: number[];
  lower?: boolean;
  territory?: TerritoryTag;
  notes?: string;
  info?: string;
  status?: string;
  /** Section keys, in the order the goals are listed here. */
  in: string[];
  /** [parent goal key, name of the set]. */
  parents?: [string, string][];
};

/** The same ID on every database, so seeding twice finds the rows already there. */
export function seedId(key: string) {
  const hex = createHash("md5").update(`leilo-goal:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const K = 1_000;
const CA_NOTE = "Placeholder until James's plan";

const section = (view: GoalView, key: string, title: string, extra: Partial<SeedSection> = {}): SeedSection => ({
  key: `${view}/${key}`,
  view,
  title,
  ...extra,
});

export const SEED_SECTIONS: SeedSection[] = [
  section("overall", "top", "Top goals", { layout: "kpi" }),
  section("overall", "company", "Company"),
  section("overall", "company-channel", "Revenue by channel", { parent: "overall/company" }),
  section("overall", "company-territory", "Revenue by territory", { parent: "overall/company" }),
  section("overall", "company-customers", "Customers, PODs and revenue per location", { parent: "overall/company" }),
  section("overall", "retention", "Retention"),
  section("overall", "retention-annual", "Annual retention", { parent: "overall/retention" }),
  section("overall", "retention-quarterly", "Quarterly retention", { parent: "overall/retention", layout: "retention-quarterly" }),
  section("overall", "retention-pace", "Pace of last year's stores", { parent: "overall/retention", layout: "retention-pace" }),
  section("overall", "retention-channel", "Retention by channel", { parent: "overall/retention", layout: "retention-channel" }),
  section("overall", "retention-direct", "Direct-only trend", { parent: "overall/retention", layout: "retention-direct" }),
  section("overall", "products", "Product type revenue"),
  section("overall", "direct", "Direct"),
  section("overall", "direct-sources", "Direct by source", { parent: "overall/direct" }),
  section("overall", "direct-health", "Direct reorders", { parent: "overall/direct" }),
  section("overall", "kehe", "KEHE"),
  section("overall", "kehe-territory", "KEHE revenue by DC territory", { parent: "overall/kehe" }),
  section("overall", "kehe-goals", "KEHE goals", { parent: "overall/kehe" }),
  section("overall", "dsd", "DSD"),
  section("overall", "dsd-territory", "DSD revenue by territory", { parent: "overall/dsd" }),
  section("overall", "dsd-southeast", "Southeast distributors", { parent: "overall/dsd" }),
  section("overall", "dsd-california", "California distributors", { parent: "overall/dsd", note: CA_NOTE }),
  section("overall", "dsd-nationwide", "Nationwide distributors", { parent: "overall/dsd" }),
  section("overall", "dsd-markets", "Key Distribution Markets", { parent: "overall/dsd" }),
  section("overall", "unfi", "UNFI"),
  section("overall", "unfi-territory", "UNFI revenue by territory", { parent: "overall/unfi" }),
  section("overall", "unfi-goals", "UNFI goals", { parent: "overall/unfi" }),
  section("overall", "retailers", "Key Retailer goals"),
  section("overall", "sprouts", "Sprouts", { parent: "overall/retailers" }),
  section("overall", "retail-priority", "Highest priority", { parent: "overall/retailers" }),
  section("overall", "retail-albertsons", "Albertsons regions", { parent: "overall/retailers" }),
  section("overall", "retail-other", "Other retailers", { parent: "overall/retailers" }),
  section("overall", "retail-southeast", "Southeast retailers", { parent: "overall/retailers" }),
  section("overall", "retail-california", "California retailers", { parent: "overall/retailers" }),

  ...(["nationwide", "southeast", "california"] as const).flatMap((view) => {
    const note = view === "california" ? { note: CA_NOTE } : {};
    return [
      section(view, "top", "Top goals", { layout: "kpi", ...note }),
      section(view, "revenue", "Revenue"),
      section(view, "channels", "Revenue by channel", { parent: `${view}/revenue`, ...note }),
      ...(view === "southeast" ? [section(view, "quarters", "Quarterly targets by channel", { parent: "southeast/revenue", layout: "quarters" as const })] : []),
      section(view, "partners", "Partners"),
      section(view, "distributors", "DSD partner revenue", { parent: `${view}/partners`, ...note }),
      section(view, "markets", "Key Distribution Markets", { parent: `${view}/partners` }),
      ...(view === "southeast" ? [section(view, "unfi", "UNFI goals", { parent: "southeast/partners" })] : []),
      section(view, "retailers", "Key Retailer goals"),
      ...(view === "california"
        ? [
            section(view, "chains", "California retailers", { parent: "california/retailers" }),
            section(view, "albertsons", "Albertsons regions", { parent: "california/retailers" }),
          ]
        : view === "southeast"
          ? [section(view, "chains", "Southeast retailers", { parent: "southeast/retailers" })]
          : [
              section(view, "chains", "Retailer launches", { parent: "nationwide/retailers" }),
              section(view, "albertsons", "Albertsons regions", { parent: "nationwide/retailers" }),
            ]),
    ];
  }),
];

type ChannelKey = "direct" | "kehe" | "dsd" | "unfi";
const CHANNELS: [ChannelKey, string][] = [
  ["direct", "Direct"],
  ["kehe", "KEHE"],
  ["dsd", "DSD"],
  ["unfi", "UNFI"],
];
const TERRITORY_NAMES: [Territory, string][] = [
  ["nationwide", "Nationwide"],
  ["southeast", "Southeast"],
  ["california", "California"],
];

/** Exact amounts from the channel by territory table; the doc's totals are these, rounded. */
const REVENUE: Record<Territory, Record<ChannelKey, number>> = {
  nationwide: { direct: 1_240 * K, kehe: 915 * K, dsd: 770 * K, unfi: 50 * K },
  southeast: { direct: 485 * K, kehe: 300 * K, dsd: 533 * K, unfi: 260 * K },
  california: { direct: 225 * K, kehe: 595 * K, dsd: 576 * K, unfi: 50 * K },
};
/** Zak's plan. */
const SOUTHEAST_QUARTERS: Record<ChannelKey | "all", number[]> = {
  all: [275 * K, 385 * K, 470 * K, 448 * K],
  direct: [110 * K, 120 * K, 130 * K, 125 * K],
  kehe: [70 * K, 75 * K, 80 * K, 75 * K],
  dsd: [95 * K, 130 * K, 160 * K, 148 * K],
  unfi: [0, 60 * K, 100 * K, 100 * K],
};
const CUSTOMERS: Record<Territory, number> = { nationwide: 1_775, southeast: 880, california: 1_050 };
const PODS: Record<Territory, number> = { nationwide: 5_500, southeast: 2_500, california: 3_050 };

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

const money = (goal: SeedGoal): SeedGoal => ({ type: "auto", unit: "usd", ...goal });
const check = (key: string, name: string, territory: TerritoryTag, sections: string[], notes?: string): SeedGoal => ({
  key,
  name,
  type: "checkbox",
  unit: "count",
  territory,
  notes,
  in: sections,
});

const distributor = (
  territory: Territory,
  key: string,
  name: string,
  metric: string | undefined,
  goal: number | undefined,
  extra: Partial<SeedGoal> = {},
) =>
  money({
    key: `dsd-${key}`,
    name,
    metric,
    goal,
    territory,
    in: [`overall/dsd-${territory}`, `${territory}/distributors`],
    parents: [[`rev-dsd-${territory}`, "Distributors"]],
    ...extra,
  });

const market = (key: string, name: string, territory: Territory, notes?: string) =>
  check(`market-${key}`, name, territory, ["overall/dsd-markets", `${territory}/markets`], notes);

const albertsons = (key: string, name: string, territory: "national" | "nationwide" | "california", notes?: string) =>
  check(
    `abs-${key}`,
    name,
    territory,
    territory === "national" ? ["overall/retail-albertsons"] : ["overall/retail-albertsons", `${territory}/albertsons`],
    notes,
  );

const retailer = (key: string, name: string, notes?: string) =>
  check(`retail-${key}`, name, "nationwide", ["overall/retail-other", "nationwide/chains"], notes);

export const SEED_GOALS: SeedGoal[] = [
  // Top row and company totals.
  money({ key: "rev-all", name: "Total revenue", metric: "rev:all:all", goal: 6_000 * K, territory: "national", in: ["overall/top"] }),
  {
    key: "ebitda",
    name: "EBITDA (year to date)",
    type: "manual",
    unit: "pct",
    goal: 0.15,
    territory: "national",
    info: "EBITDA as a percent of revenue, year to date. ARK does not hold costs, so an admin types it in. Every entry is kept with its date and who added it, and the newest one shows here.",
    in: ["overall/top"],
  },
  { key: "customers-all", name: "Total customers", type: "auto", unit: "count", metric: "customers:all", goal: sum(Object.values(CUSTOMERS)), territory: "national", in: ["overall/top", "overall/company-customers"] },
  { key: "pods-all", name: "Total PODs", type: "auto", unit: "count", metric: "pods:all", goal: sum(Object.values(PODS)), territory: "national", in: ["overall/top", "overall/company-customers"] },
  { key: "ret-customers", name: "Annual customer retention", type: "auto", unit: "pct", metric: "ret:customers:all", growth: 0.2, territory: "national", in: ["overall/top", "overall/retention-annual"] },
  { key: "ret-revenue", name: "Annual revenue retention", type: "auto", unit: "pct", metric: "ret:revenue:all", growth: 0.2, territory: "national", in: ["overall/retention-annual"] },

  // Territory totals: under Company on Overall, on top of each territory view.
  ...TERRITORY_NAMES.map(([territory, name]) =>
    money({
      key: `rev-${territory}`,
      name: `${name} revenue`,
      metric: `rev:all:${territory}`,
      goal: sum(Object.values(REVENUE[territory])),
      quarters: territory === "southeast" ? SOUTHEAST_QUARTERS.all : undefined,
      territory,
      in: ["overall/company-territory", `${territory}/top`, ...(territory === "southeast" ? ["southeast/quarters"] : [])],
      parents: [["rev-all", "Territories"]],
    }),
  ),
  ...CHANNELS.map(([channel, name]) =>
    money({
      key: `rev-${channel}`,
      name: `${name} revenue`,
      metric: `rev:${channel}:all`,
      goal: sum(TERRITORY_NAMES.map(([territory]) => REVENUE[territory][channel])),
      territory: "national",
      in: ["overall/company-channel", channel === "direct" ? "overall/direct-sources" : `overall/${channel}-territory`],
      parents: [["rev-all", "Channels"]],
    }),
  ),
  ...CHANNELS.flatMap(([channel, channelName]) =>
    TERRITORY_NAMES.map(([territory, name]) =>
      money({
        key: `rev-${channel}-${territory}`,
        name: `${name} ${channelName}`,
        metric: `rev:${channel}:${territory}`,
        goal: REVENUE[territory][channel],
        quarters: territory === "southeast" ? SOUTHEAST_QUARTERS[channel] : undefined,
        territory,
        in: [
          ...(channel === "direct" ? [] : [`overall/${channel}-territory`]),
          `${territory}/channels`,
          ...(territory === "southeast" ? ["southeast/quarters"] : []),
        ],
        parents: [
          [`rev-${channel}`, "Territories"],
          [`rev-${territory}`, "Channels"],
        ],
      }),
    ),
  ),
  ...TERRITORY_NAMES.map(
    ([territory, name]): SeedGoal => ({
      key: `customers-${territory}`,
      name: `${name} customers`,
      type: "auto",
      unit: "count",
      metric: `customers:${territory}`,
      goal: CUSTOMERS[territory],
      territory,
      in: ["overall/company-customers", `${territory}/top`],
      parents: [["customers-all", "Territories"]],
    }),
  ),
  // One overall POD number on Overall; each territory's own is on its view.
  ...TERRITORY_NAMES.map(
    ([territory, name]): SeedGoal => ({
      key: `pods-${territory}`,
      name: `${name} PODs`,
      type: "auto",
      unit: "count",
      metric: `pods:${territory}`,
      goal: PODS[territory],
      territory,
      in: [`${territory}/top`],
      parents: [["pods-all", "Territories"]],
    }),
  ),
  // The plan's number: $6.00M ÷ 3,705 customers = $1,619, a set goal, not growth on the baseline (Weston, Dec 26, 2026).
  money({ key: "rev-per-customer", name: "Revenue per customer", metric: "rev-per-customer:all", goal: 1_619, territory: "national", in: ["overall/company-customers"] }),
  // Store health. Seeded as "Average revenue per location" until Dec 26, 2026; scripts/goals/split-revenue-per-location.mts renames it where it exists.
  money({ key: "avg-rev", name: "Avg store run rate", metric: "avg-rev:all", growth: 0.08, territory: "national", in: ["overall/company-customers"] }),
  money({ key: "avg-rev-established", name: "Established stores (12+ months)", metric: "avg-rev:established", growth: 0.08, territory: "national", in: ["overall/company-customers"] }),

  // Product types. Goals are left blank for Weston to fill.
  ...(
    [
      ["cans", "Cans/RTDs", "RTDs/Cans"],
      ["powders", "Kava Powders", "Kava Powders"],
      ["extract", "Kava Extract", "Kava Extract"],
      ["flakes", "Kava Flakes", "Kava Flakes"],
    ] as const
  ).map(([key, name, family]) =>
    money({ key: `product-${key}`, name, metric: `product:${family}`, territory: "national", in: ["overall/products"], parents: [["rev-all", "Product types"]] }),
  ),

  // Direct. The workbook sources added up to $1.986M, $36K over the $1.95M goal; each was cut 1.8% (Weston, Dec 25, 2026).
  ...(
    [
      ["airgoods", "Airgoods", 305 * K],
      ["reprally", "RepRally", 95 * K],
      ["wholesale", "Wholesale site and other Direct", 1_550 * K],
    ] as const
  ).map(([key, name, goal]) =>
    money({ key: `src-${key}`, name, metric: `src:${key}`, goal, territory: "national", in: ["overall/direct-sources"], parents: [["rev-direct", "Direct sources"]] }),
  ),
  { key: "day180", name: "Direct locations reordering by day 180", type: "auto", unit: "pct", metric: "direct:day180", baseline: 0.5, goal: 0.65, territory: "national", notes: "2026 baseline: the national 50.0% (169 of 338 locations), not the Southeast's 52% (Weston, Dec 25, 2026).", in: ["overall/direct-health"] },
  { key: "overdue", name: "Direct locations overdue on Reorder Radar", type: "auto", unit: "count", metric: "direct:overdue", goal: 50, lower: true, territory: "national", notes: "Goal: under 50.", in: ["overall/direct-health"] },

  // KEHE.
  check("kehe-dc15", "Open KEHE DC 15", "national", ["overall/kehe-goals"]),
  { key: "kehe-fill", name: "KEHE fill rate across the year", type: "auto", unit: "pct", metric: "fill:kehe", goal: 0.9, territory: "national", notes: "90% or higher, measured across all of 2027.", in: ["overall/kehe-goals"] },

  // DSD distributors.
  distributor("southeast", "florida", "Florida: Mexcor or replacement (incl. ABC)", "dsd:48571245344", 150 * K, { notes: "Add the replacement's company to the metric when it is signed." }),
  distributor("southeast", "empire", "Empire (GA)", "dsd:54800186670", 150 * K),
  distributor("southeast", "alabev", "Alabev (AL)", "dsd:8740889662", 103_500),
  distributor("southeast", "tennessee", "Tennessee: Empire TN or new partner (new)", "dsd-state:TN", 50 * K),
  distributor("southeast", "north-carolina", "North Carolina partner (new)", "dsd-state:NC", 30 * K),
  distributor("southeast", "eastside", "EastSide (Orlando)", "dsd:61985402525", 30 * K),
  distributor("southeast", "se-other", "BPS, My Beverage Co, other", "dsd-rest:southeast", 20 * K),
  distributor("southeast", "south-carolina", "South Carolina partner (new)", "dsd-state:SC", undefined, { notes: "Upside: no number in the plan." }),
  distributor("california", "lad", "LAD", "dsd:52706785428", 384 * K),
  distributor("california", "john-lenore", "John Lenore", "dsd:57248073840", 180 * K),
  distributor("california", "norcal", "San Francisco / NorCal partner (new)", undefined, undefined, { baseline: 0, notes: "Goal TBD. Set the metric to the partner's company once signed." }),
  distributor("california", "ca-other", "Other California partners (balance to goal)", "dsd-rest:california", 12 * K),
  distributor("nationwide", "gold-coast", "Gold Coast (NYC)", "dsd:13125363335", 120 * K),
  distributor("nationwide", "romano", "Romano (IL)", "dsd:31505516309", 120 * K),
  distributor("nationwide", "briggs", "Briggs (MT)", "dsd:34451382448", 100 * K),
  distributor("nationwide", "elite", "Elite Brands (CO)", "dsd:30301116749", 80 * K),
  distributor("nationwide", "botanical", "Botanical Channel (NY)", "dsd:8589771069", 65 * K),
  distributor("nationwide", "cali-sober", "Cali Sober (New Orleans)", "dsd:52832003420", 60 * K),
  distributor("nationwide", "premier-island", "Premier Island (HI)", "dsd:33255740537", 50 * K),
  distributor("nationwide", "bellwether", "Bellwether (NV)", "dsd:57790353459", 35 * K, { notes: "Longstraw LLC in HubSpot (website bellwethernv.com)." }),
  distributor("nationwide", "sixth-city", "Sixth City (OH)", "dsd:30355049326", 30 * K),
  distributor("nationwide", "sandstrom", "AM Spirits / Sandstrom (new)", "dsd:61248912003", 30 * K, { notes: "Counts Sandstroms. AM Spirits is not a company in HubSpot yet." }),
  distributor("nationwide", "mission", "Mission Sales (MN)", "dsd:51571394435", 25 * K),
  distributor("nationwide", "noelke", "Noelke (WI, new)", "dsd:61434664210", 20 * K),
  distributor("nationwide", "nw-other", "Other and new partners (balance to goal)", "dsd-rest:nationwide", 35 * K, { notes: "INFD's 2026 sales ($51,038) are in here, with no 2027 goal of their own. It no longer distributes Leilo." }),

  // Key Distribution Markets.
  market("tennessee", "Tennessee", "southeast", "End of Q1, launch in February. Empire TN or new partner; CMC shared rep in Nashville."),
  market("north-carolina", "North Carolina", "southeast", "Sign in May, launch in June. Adams, Skyland or Empire."),
  market("south-carolina", "South Carolina", "southeast", "Sign in July, launch in August. Southern Crown or new partner."),
  market("florida", "Florida: replace current distributor", "southeast", "Decision by Mar 31. Replacement signed before notice to Mexcor."),
  market("san-francisco", "San Francisco", "california", "Date TBD. Part of the California goals."),
  market("hawaii", "Hawaii (additional partner)", "nationwide", "Date TBD. Island Distributing is the top target on file."),
  market("arizona", "Arizona", "nationwide", "Date TBD. Also supports Sprouts stores."),
  market("texas", "Texas", "nationwide", "Date TBD. Also supports Sprouts stores."),
  market("new-hampshire", "New Hampshire", "nationwide", "Date TBD."),
  market("washington", "Washington", "nationwide", "Date TBD."),
  market("oregon", "Oregon", "nationwide", "Date TBD."),
  market("utah", "Utah", "nationwide", "Date TBD."),
  market("kentucky", "Kentucky", "nationwide", "Date TBD. For Liquor Barn; from the planning docs, confirm."),
  market("wisconsin", "Wisconsin", "nationwide", "Date TBD. Noelke; in the DSD goals at $20K, confirm."),

  // UNFI.
  check("unfi-dc", "Activate a UNFI DC", "national", ["overall/unfi-goals"], "By end of Q1, ahead of the Fresh Market April reset."),
  check("unfi-fresh-market", "The Fresh Market cold case through UNFI", "southeast", ["overall/unfi-goals", "southeast/unfi"], "April reset; $260K."),
  check("unfi-winn-dixie", "Backup: Winn-Dixie full rollout through UNFI Sarasota", "southeast", ["overall/unfi-goals", "southeast/unfi"], "If Fresh Market says no."),
  check("unfi-endless-aisle", "UNFI Endless Aisle", "national", ["overall/unfi-goals"], "Application in progress."),
  check("unfi-show", "Attend one UNFI show", "national", ["overall/unfi-goals"], "East Jun 22–24 or Central/West Jul 20–22."),

  // Sprouts.
  money({ key: "sprouts-revenue", name: "Revenue to Sprouts", metric: "retailer:15195833782:revenue", goal: 1_000 * K, territory: "national", in: ["overall/sprouts"] }),
  { key: "sprouts-fill", name: "Sprouts fill rate", type: "auto", unit: "pct", metric: "retailer:15195833782:fill", goal: 0.9, territory: "national", notes: "90% or higher.", in: ["overall/sprouts"] },
  {
    key: "sprouts-gaps",
    name: "D-grid gaps (authorized SKUs not ordered)",
    type: "manual",
    unit: "count",
    baseline: 662,
    lower: true,
    territory: "national",
    notes: "662 missing SKU instances across 266 stores in 2026. No goal number yet.",
    info: "Authorized Sprouts SKUs a store has not ordered, one count per store and SKU. It comes from the Sprouts D-grid, which ARK does not read, so an admin types it in.",
    in: ["overall/sprouts"],
  },
  check("sprouts-sticks", "Drink mix / stick packs authorized and shipping", "national", ["overall/sprouts"], "Not carried in 2026."),
  check("sprouts-flavors", "Two more can flavors authorized", "national", ["overall/sprouts"]),

  // Key retailers.
  check("retail-whole-foods", "Whole Foods Market", "national", ["overall/retail-priority"], "Stick packs. 2027 review."),
  check("retail-fresh-thyme", "Fresh Thyme", "nationwide", ["overall/retail-priority", "nationwide/chains"]),
  check("retail-fresh-market", "The Fresh Market", "southeast", ["overall/retail-priority", "southeast/chains"], "Cans (cold case) via UNFI. Decision in January, reset in April."),
  { key: "retail-albertsons", name: "Albertsons regions", type: "status", unit: "count", status: "See the Albertsons regions list", territory: "national", in: ["overall/retail-priority"] },
  albertsons("hq", "ABS National HQ", "national", "Green Spoon (Campbell Scott) covers."),
  albertsons("southern", "ABS Southern", "nationwide", "Carried today via KEHE; January promo needs replacing."),
  albertsons("mountain-north", "ABS Mountain West North", "nationwide"),
  albertsons("mountain-south", "Safeway Mountain West South", "nationwide", "Liquor: one kava item slated for Spring 2027; waiting to see how it does."),
  albertsons("jewel-osco", "Jewel-Osco", "nationwide", "2027 new item review closed; reconnect in the back half of 2027."),
  albertsons("shaws", "Shaw's", "nationwide", "Pitched Nov 12."),
  albertsons("mid-atlantic", "Safeway Mid-Atlantic", "nationwide", "Pitched Nov 12."),
  albertsons("kings", "King's and Balducci's", "nationwide", "Pitched Nov 12."),
  albertsons("haggen", "Haggen", "nationwide"),
  albertsons("seattle", "ABS Seattle", "nationwide", "Pitched Nov 12."),
  albertsons("portland", "ABS Portland", "nationwide", "Pitched Nov 12."),
  albertsons("southwest", "ABS Southwest", "nationwide", "Pitched Nov 12."),
  albertsons("united", "United (The United Family)", "nationwide", "Pitched Nov 12."),
  albertsons("norcal", "Safeway NorCal", "california", "Pitched Nov 12."),
  albertsons("andronicos", "Andronico's", "california", "Confirm: already ordering through KEHE (ACI NorCal)."),
  albertsons("socal", "ABS SoCal", "california", "Closed for Spring Wave 3 '27; next window Wave 8 '27 (details late February); samples sent."),
  albertsons("pavilions", "Pavilions", "california"),
  check("retail-total-wine", "Total Wine & More", "national", ["overall/retail-other"]),
  retailer("liquor-barn", "Liquor Barn (KY)", "Launch in January 2027."),
  retailer("foodland", "Foodland (HI)"),
  retailer("goody-goody", "Goody Goody (TX)"),
  retailer("fruitful-yield", "Fruitful Yield (IL)"),
  retailer("wegmans", "Wegmans"),
  retailer("meijer", "Meijer"),
  retailer("new-seasons", "New Seasons (OR/WA)"),
  retailer("market-of-choice", "Market of Choice (OR)"),
  retailer("northwest-grocers", "Northwest Grocers (WA/OR)"),
  retailer("metropolitan-market", "Metropolitan Market (WA)"),
  retailer("lunds-byerlys", "Lunds & Byerlys (MN)"),
  retailer("pcc", "PCC Community Markets (WA)"),
  retailer("central-market", "Central Market (TX)"),
  retailer("heb", "H-E-B (TX)"),
  ...(
    [
      ["lowes-foods", "Lowe's Foods", "80 stores; review submitted Nov 17; Q2 start if approved."],
      ["winn-dixie", "Winn-Dixie", "Full store rollout, using ABC results; via Mexcor/UNFI."],
      ["harris-teeter", "Harris Teeter", "Second chain target for Q3; 2028 review in November."],
      ["publix", "Publix", "Cans review starts Mar 19; vitamin set and white label in discussion."],
    ] as const
  ).map(([key, name, notes]) => check(`retail-${key}`, name, "southeast", ["overall/retail-southeast", "southeast/chains"], notes)),
  ...(
    [
      ["raleys", "Raley's"],
      ["mothers", "Mother's Market"],
      ["erewhon", "Erewhon"],
      ["lazy-acres", "Lazy Acres"],
      ["mollie-stones", "Mollie Stone's"],
    ] as const
  ).map(([key, name]) => check(`retail-${key}`, name, "california", ["overall/retail-california", "california/chains"])),
];

/** The seed as table rows. */
export function seedRows() {
  const positions = new Map<string, number>();
  const next = (list: string) => {
    const position = positions.get(list) ?? 0;
    positions.set(list, position + 1);
    return position;
  };
  return {
    sections: SEED_SECTIONS.map((item) => ({
      id: seedId(`section/${item.key}`),
      view: item.view,
      parent_id: item.parent ? seedId(`section/${item.parent}`) : null,
      title: item.title,
      note: item.note ?? null,
      layout: item.layout ?? "auto",
      position: next(`sections/${item.parent ?? item.view}`),
    })),
    goals: SEED_GOALS.map((item) => ({
      id: seedId(item.key),
      name: item.name,
      type: item.type ?? "auto",
      unit: item.unit ?? "usd",
      metric: item.metric ?? null,
      baseline: item.baseline ?? null,
      goal_value: item.goal ?? null,
      goal_growth: item.growth ?? null,
      quarter_targets: item.quarters ?? null,
      lower_is_better: item.lower ?? false,
      territory: item.territory ?? null,
      notes: item.notes ?? null,
      info: item.info ?? null,
      status_text: item.status ?? null,
    })),
    placements: SEED_GOALS.flatMap((item) =>
      item.in.map((key) => ({ goal_id: seedId(item.key), section_id: seedId(`section/${key}`), position: next(`goals/${key}`) })),
    ),
    parents: SEED_GOALS.flatMap((item) =>
      (item.parents ?? []).map(([parent, grouping]) => ({ goal_id: seedId(item.key), parent_id: seedId(parent), grouping })),
    ),
  };
}
