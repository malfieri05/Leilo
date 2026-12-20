export const STOCK_DC_PLACE: Record<string, string> = {
  "01": "St. Augustine, FL",
  "12": "Aurora, CO",
  "14": "Phoenix, AZ",
  "16": "Bloomington, IN",
  "18": "Romeoville, IL",
  "19": "Dallas/FW, TX",
  "25": "Portland, OR",
  "27": "North East, MD",
  "31": "Miami, FL",
  "33": "Stockton, CA",
  "41": "Chino, CA",
  "45": "Ontario, CA",
  "46": "Tualatin, OR",
  "55": "Douglasville, GA",
};

export const STOCK_SKU_ORDER = [
  "Piña Colada",
  "Lime Margarita",
  "Moscow Mule",
  "Tangerine Mango",
  "Blackberry Orange",
  "Rasp Hibiscus",
  "Piña Colada 4pk",
  "Rasp Hibiscus 4pk",
  "Relax Berry Pkt",
  "Relax Lemon Pkt",
];

export function stockDcLabel(code: string, name: string) {
  const place = STOCK_DC_PLACE[code] ?? (name.trim() || code);
  if (!code || place === code || place.endsWith(`-${code}`)) return place;
  return `${place}-${code}`;
}

export function shortStockSkuName(description: string) {
  const text = description.toUpperCase();
  if (text.includes("PINA COLADA") && text.includes("4PK")) return "Piña Colada 4pk";
  if (text.includes("PINA COLADA")) return "Piña Colada";
  if (text.includes("LIME MARGARITA")) return "Lime Margarita";
  if (text.includes("MOSCOW MULE")) return "Moscow Mule";
  if (text.includes("TANGERINE MANGO")) return "Tangerine Mango";
  if (text.includes("BLACKBERRY")) return "Blackberry Orange";
  if ((text.includes("RASP") || text.includes("HIBISCUS") || text.includes("HBSCS")) && text.includes("4PK")) {
    return "Rasp Hibiscus 4pk";
  }
  if (text.includes("RASP") || text.includes("HIBISCUS") || text.includes("HBSCS")) return "Rasp Hibiscus";
  if (text.includes("RELAX BERRY")) return "Relax Berry Pkt";
  if (text.includes("RELAX LEMON")) return "Relax Lemon Pkt";
  return description;
}

export function compareStockSkus(left: string, right: string) {
  const leftIndex = STOCK_SKU_ORDER.indexOf(left);
  const rightIndex = STOCK_SKU_ORDER.indexOf(right);
  if (leftIndex !== -1 || rightIndex !== -1) {
    return (leftIndex === -1 ? STOCK_SKU_ORDER.length : leftIndex) - (rightIndex === -1 ? STOCK_SKU_ORDER.length : rightIndex);
  }
  return left.localeCompare(right);
}
