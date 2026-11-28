/** Fallback territory prose when HubSpot Distributor Territory is blank (from ARK partner table). */
export function seedTerritoryForName(name: string) {
  const key = name.toLowerCase();
  if (key.includes("briggs")) {
    return "MT counties: Yellowstone, Carbon, Big Horn, Wheatland, Stillwater, Golden Valley, Musselshell, Sweet Grass, Park, Gallatin, Madison.";
  }
  if (key.includes("empire")) {
    return "GA: statewide, all counties (per August 2026 draft agreement). Industry Type: excludes Smoke/Head Shop, C-Stores, Kava Bars and On-Premise.";
  }
  if (key.includes("roman")) return "IL: statewide, all counties.";
  if (key.includes("elite")) {
    return "CO: statewide, retailers with a CO liquor license (rural areas may not be serviced).";
  }
  if (key.includes("john lenore") || key.includes("jlc")) {
    return "CA: San Diego County.";
  }
  if (key.includes("lad") || key.includes("los angeles distributing")) {
    return "CA counties: Los Angeles, Orange, Riverside, San Bernardino, San Diego, Santa Barbara, Ventura.";
  }
  if (key.includes("gold coast")) return "NY: Manhattan, Brooklyn, and Queens, New York.";
  if (key.includes("alabev")) return "AL: State of Alabama, all counties.";
  if (key.includes("botanical")) return "NY: Long Island (Nassau and Suffolk Counties).";
  if (key.includes("gusto")) {
    return "MT counties: Glacier, Toole, Liberty, Hill, Blaine, Phillips, Valley, Daniels, Sheridan, Roosevelt, Richland, McCone, Dawson, Wibaux, Prairie, Garfield, Petroleum, Fergus, Judith Basin, Chouteau, Pondera, Teton, Cascade, Lewis and Clark, Meagher, Broadwater, Rosebud, Treasure, Custer, Fallon, Carter, Powder River.";
  }
  if (key.includes("infd") || key.includes("smnr")) {
    return "CO Front Range: southern Larimer, Boulder, Broomfield, western Adams, Denver, Jefferson, Arapahoe, northern Douglas, Gilpin and eastern Clear Creek Counties.";
  }
  if (key.includes("cchg") || key.includes("craft collective")) {
    return "MA and RI: all counties, cities and towns (alcohol- and hemp-licensed retailers).";
  }
  if (key.includes("premier island") || key.includes("pib")) return "HI: all Hawaiian Islands (semi-exclusive).";
  if (key.includes("cali sober")) return "LA: Greater New Orleans area.";
  if (key.includes("mexcor") || key.includes("mex cor")) return "FL (counties to confirm; Encompass portal).";
  if (key.includes("6th city") || key.includes("sixth city")) return "OH (counties to confirm per agreement).";
  if (key.includes("bellwether") || key.includes("bowers")) return "NV (counties to confirm).";
  if (key.includes("james") && key.includes("mn")) return "MN (counties to confirm).";
  if (key.includes("travis") || key.includes("doupe")) return "NY: Long Island (Botanical Channel overlap).";
  if (key === "lad" || key.includes("los angeles distributing")) {
    return "CA counties: Los Angeles, Orange, Riverside, San Bernardino, San Diego, Santa Barbara, Ventura.";
  }
  return null;
}