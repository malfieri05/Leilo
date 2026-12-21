import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "@/lib/sources/fields";
import type { LineDraft } from "@/lib/sources/types";

export type HubSpotRawLineItem = {
  name: string;
  quantity: number | null;
  amount: number | null;
};

export type HubSpotSkuMap = {
  lines: Map<string, MappedLineRule>;
  recipes: Map<string, VarietyRecipe>;
};

type MappedLineRule = {
  productType: string;
  masterSku: string;
  lineType: string;
  unitsPerQty: number | null;
  varietyRecipe: string;
};

type VarietyRecipe = {
  packSize: number;
  shares: { sku: string; units: number }[];
};

const FLAVOR_COLUMNS: { header: string; sku: string }[] = [
  { header: "Raspberry Hibiscus", sku: "Raspberry Hibiscus – Single Can" },
  { header: "Blackberry Orange", sku: "Blackberry Orange – Single Can" },
  { header: "Tangerine Mango", sku: "Tangerine Mango – Single Can" },
  { header: "Pina Colada", sku: "Pina Colada – Single Can" },
  { header: "Lime Margarita", sku: "Lime Margarita – Single Can" },
  { header: "Moscow Mule", sku: "Moscow Mule – Single Can" },
  { header: "Luna Sleep", sku: "Luna Sleep – Single Can" },
  { header: "Unassigned cans", sku: "Unassigned cans" },
  { header: "Berry", sku: "Drink Mix Berry – Single Stick" },
  { header: "Lemon Lime", sku: "Drink Mix Lemon Lime – Single Stick" },
  { header: "Orange", sku: "Drink Mix Orange – Single Stick" },
  { header: "Unassigned sticks", sku: "Unassigned sticks" },
];

let cached: HubSpotSkuMap | null = null;

export function loadHubSpotSkuMap(): HubSpotSkuMap {
  if (cached) return cached;
  const dir = join(process.cwd(), "fixtures/hubspot-sku-map");
  cached = parseHubSpotSkuMap({
    lineItems: readFileSync(join(dir, "line-item-mapping.csv"), "utf8"),
    variety: readFileSync(join(dir, "variety-routing.csv"), "utf8"),
  });
  return cached;
}

export function parseHubSpotSkuMap(input: { lineItems: string; variety: string }): HubSpotSkuMap {
  const lines = new Map<string, MappedLineRule>();
  for (const row of parseCsv(input.lineItems)) {
    const pipeline = (row.Pipeline ?? "").trim();
    const name = (row["Line item name"] ?? "").trim();
    if (!pipeline || !name) continue;
    const units = Number(row["Cans / sticks per qty"]);
    lines.set(mapKey(pipeline, name), {
      productType: (row["Product Type"] ?? "").trim(),
      masterSku: (row["Master SKU"] ?? "").trim(),
      lineType: (row["Default line type"] ?? "").trim(),
      unitsPerQty: Number.isFinite(units) ? units : null,
      varietyRecipe: (row["Variety recipe"] ?? "").trim(),
    });
  }

  const recipes = new Map<string, VarietyRecipe>();
  for (const row of parseCsv(input.variety)) {
    const name = (row.Recipe ?? "").trim();
    if (!name) continue;
    const packSize = Number(row["Cans / sticks per pack"]);
    const shares = FLAVOR_COLUMNS.flatMap((column) => {
      const units = Number(row[column.header]);
      if (!Number.isFinite(units) || units === 0) return [];
      return [{ sku: column.sku, units }];
    });
    recipes.set(normalize(name), { packSize: Number.isFinite(packSize) && packSize > 0 ? packSize : 1, shares });
  }
  return { lines, recipes };
}

export function mappingPipeline(orderName: string) {
  const name = orderName.toLowerCase();
  if (name.includes("#k-") || /(^|\s)k-/.test(name)) return "KEHE Orders";
  if (name.includes("#dsd-") || name.includes("dsd-")) return "DSD to Retailer Orders";
  return "Order Pipeline";
}

export function mapHubSpotOrderLines(
  input: {
    orderName: string;
    revenue: number | null;
    /** SKU dollars. Defaults to `revenue` when omitted. */
    productRevenue?: number | null;
    lines: HubSpotRawLineItem[] | null;
  },
  map = loadHubSpotSkuMap(),
): LineDraft[] {
  const product = input.productRevenue !== undefined ? input.productRevenue : input.revenue;
  if (!input.lines) return fallbackLines(input.orderName, product);
  if (input.lines.length === 0) return fallbackLines(input.orderName, product);
  const pipeline = mappingPipeline(input.orderName);
  return input.lines.flatMap((line) => mapOneLine(pipeline, line, map));
}

/** KEHE product ordered / shipped once, on the first line, so a sum does not multiply it. */
export function stampKeheCases(lines: LineDraft[], ordered: number | null, shipped: number | null): LineDraft[] {
  if (ordered == null && shipped == null) return lines;
  if (lines.length === 0) {
    return [{ sku: null, productType: null, quantity: null, revenue: null, casesOrdered: ordered, casesShipped: shipped }];
  }
  return lines.map((line, index) => (index === 0 ? { ...line, casesOrdered: ordered, casesShipped: shipped } : line));
}

function mapOneLine(pipeline: string, line: HubSpotRawLineItem, map: HubSpotSkuMap): LineDraft[] {
  const name = line.name.trim();
  if (!name || isShippingLine(name)) return [];
  const source = { lineName: name, linePipeline: pipeline };
  const rule = map.lines.get(mapKey(pipeline, name));
  if (!rule) {
    return [
      {
        sku: name,
        productType: name,
        quantity: line.quantity,
        revenue: line.amount,
        ...source,
      },
    ];
  }
  if (!isProductSku(rule.masterSku, rule.productType)) return [];

  const qty = line.quantity ?? 0;
  const multiplier = rule.unitsPerQty ?? 1;
  const sign = line.amount != null && line.amount < 0 ? -1 : 1;
  const units = qty * multiplier * sign;
  const sample = isSample(rule.lineType, line.amount);
  const revenue = sample ? 0 : line.amount;
  const recipe = rule.varietyRecipe ? map.recipes.get(normalize(rule.varietyRecipe)) : undefined;
  if (recipe && recipe.shares.length && units !== 0) {
    return expandVariety(recipe, units, revenue, sample).map((part) => ({ ...part, ...source }));
  }
  return [
    {
      sku: rule.masterSku,
      productType: rule.masterSku,
      quantity: units,
      revenue,
      ...source,
    },
  ];
}

function expandVariety(recipe: VarietyRecipe, units: number, revenue: number | null, sample: boolean): LineDraft[] {
  const totalShare = recipe.shares.reduce((sum, share) => sum + share.units, 0);
  if (totalShare <= 0) return [];
  const scale = units / recipe.packSize;
  const split = sample ? 0 : revenue;
  let allocated = 0;
  return recipe.shares.map((share, index) => {
    const quantity = share.units * scale;
    const last = index === recipe.shares.length - 1;
    const portion = split == null ? null : last ? roundMoney(split - allocated) : roundMoney(split * (share.units / totalShare));
    if (portion != null) allocated += portion;
    return {
      sku: share.sku,
      productType: share.sku,
      quantity,
      revenue: sample ? 0 : portion,
    };
  });
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function fallbackLines(orderName: string, revenue: number | null): LineDraft[] {
  return revenue != null && revenue !== 0 ? [{ sku: orderName || null, productType: null, quantity: 1, revenue }] : [];
}

function isProductSku(masterSku: string, productType: string) {
  if (!masterSku || masterSku.startsWith("—") || masterSku === "-") return false;
  if (!productType || productType === "—" || productType === "-") return false;
  return true;
}

function isShippingLine(name: string) {
  return /^shipping(\b|[- ])/i.test(name.trim());
}

function isSample(lineType: string, amount: number | null) {
  if (/^sample$/i.test(lineType)) return true;
  if (/paid \(sample if \$0\)/i.test(lineType) && (!amount || amount === 0)) return true;
  return false;
}

function mapKey(pipeline: string, name: string) {
  return `${normalize(pipeline)}|${normalize(name)}`;
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}
