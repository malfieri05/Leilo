import { LEAD_TYPES, type LeadType } from "@/config/lead-finder";

/** Pure rules for what a store listing is. Run by the store data load, so changing one needs a new load. */

export type Listing = { name: string; category: string; brand: string | null; website: string | null };

const FUEL =
  /\b(arco|am\s*\/?\s*pm|chevron|extra\s*mile|texaco|shell|76|conoco|phillips 66|mobil|exxon|valero|sinclair|gulf|citgo|marathon|sunoco|bp|conserv|speedway|fastrip|vp racing|murphy (?:usa|express)|kwik fill|getty|cenex|maverik)\b/i;
const CONVENIENCE =
  /\b(7\s*-?\s*(?:11|eleven)|circle k|quik stop|kwik (?:trip|shop|stop)|wawa|sheetz|quik\s?trip|racetrac|raceway|casey'?s|love'?s travel|pilot travel|flying j|travelcenters|cumberland farms|royal farms|stewart'?s shops|quickchek|kum & go|allsup'?s|stripes|buc-?ee'?s|thorntons|holiday stationstores?|turkey hill|rutter'?s|getgo|parker'?s kitchen|spinx|yesway|dash in|stinker|plaid pantry|minit mart|food mart|mini\s?mart|quick stop|convenience)\b/i;
const NOT_A_STOP =
  /\b(charg(?:e|er|ing)\w*|supercharger|electrify|propane|cardlock|card lock|cng|hydrogen|marina|truck wash|car wash|heating oil|oil co(?:mpany)?|petroleum|bitcoin|coin\s?(?:star|cloud|flip)|atm|locker|costco|sam'?s club|walmart|kroger|safeway|albertsons|vons|h-?e-?b|king soopers|fry'?s|meijer|hy-?vee|fuel cent(?:er|re))\b/i;
/** Listed under a store category but never that store: closed chains, pharmacies, dollar stores, counters inside another store, services. */
const NEVER_A_LEAD =
  /\b(99 cents only|rite aid|kangaroo express|fresh & easy|cvs|walgreens|dollar (?:tree|general)|family dollar|five below|big lots|miracle-ear|beltone|hearing aid|genji sushi|kikka sushi|bishops' storehouse|home storage center|corporate office|farrier|horseshoe|garage door|(?:permanently|temporarily) closed|pickup and delivery|independent distributor)\b|[-–(]\s*closed\b|\b(?:whole foods|wfm) (?:bakery|coffee bar)\b/i;
/** Grocery chains whose listings often lack a brand and website. */
const GROCERY_CHAINS =
  /^(walmart|kroger|publix|winn-?dixie|vons|safeway|albertsons|piggly wiggly|harris teeter|food lion|save-?a-?lot|aldi|lidl|stop & shop|shop ?rite|h-?e-?b|hy-?vee|giant eagle|food city|ruler foods|food universe|key food|smart (?:&|and) final|supervalu|target)\b/i;
const NATURAL_CHAINS =
  /^(?:whole foods(?: market)?$|whole foods market|sprouts$|sprouts farmers|central market$)|\b(natural grocers|fresh thyme|lazy acres|earth fare|mom'?s organic|mother'?s market|erewhon|new seasons|pcc community|jimbo'?s|bristol farms|natural food warehouse|fairway market|the fresh market|clark'?s nutrition|lassens|akin'?s natural|chamberlin'?s|vitamin cottage|lucky'?s market|new leaf community|down to earth|market of choice|better health market|kimberton whole foods|good earth natural)\b/i;
const NOT_GROCERY = /\b(dollar|food bank|pantry|7\s*-?\s*eleven|circle k|smoke|vape|liquor|gas|cafe|restaurant|catering|distribut\w+|wholesale)\b/i;
const ALCOHOL_FREE = /\b(non-?\s?alcoholic|alcohol[- ]free|zero[- ]proof|spirit[- ]free|sober (?:bar|curious|social)|(?<!blow )dry (?:bar|goods beverage)|na bottle|n\/a bottle)\b/i;

const GROCERY = /grocery|supermarket|^health_market$|^health_food_store$/;
const RETAIL = /^(convenience_store|grocery_store|specialty_foods_store|gas_station|liquor_store|beer_wine_spirits_store|tobacco_shop|smoke_and_vape_store|health_food_store|vitamin_and_supplement_store|supermarket|organic_grocery_store|health_market|herb_and_spice_store|cannabis_dispensary)$/;
const DRINKS = /^(bar|pub|cocktail_bar|lounge|sports_bar|dive_bar|irish_pub|tiki_bar|wine_bar|beer_bar|beer_garden|gastropub|gay_bar|hookah_bar)$/;
const CAFES = /^(coffee_shop|cafe|tea_room|bubble_tea_shop|smoothie_juice_bar)$/;

export function isGasStation(listing: Pick<Listing, "name" | "category">) {
  return /^(gas_station|fueling_station|truck_stop)$/.test(listing.category);
}

/** Sites that list many businesses, so sharing one does not make stores a chain. */
const SHARED_SITES =
  /(^|\.)(facebook|instagram|google|goo|yelp|doordash|ubereats|grubhub|toasttab|square|clover|wixsite|weebly|godaddysites|business|linktr|tiktok|twitter|x|yellowpages|mapquest|foursquare|tripadvisor|opentable|slicelife|wordpress|blogspot|squarespace|shopify|myshopify|leafly|weedmaps|bit|site123|webs|city-hall|edan|res-menu|coinflip|bitcoindepot|coinhub|athenabitcoin|coincloud|rockitcoin|byte-federal|bytefederal|menufy|chownow|spoton)\.(com|me|site|ee|ly|io|gl|page|net|tech|web\.app)$/;

/** Web address without www or path, or null for a shared site. */
export function siteOf(website: string | null | undefined): string | null {
  const host = /^(?:https?:\/\/)?(?:www\.|locations?\.|stores?\.|local\.|find\.)*([a-z0-9.-]+\.[a-z]{2,})/i.exec(website?.trim() ?? "")?.[1]?.toLowerCase();
  return host && !SHARED_SITES.test(host) ? host : null;
}

/** Part of a chain or franchise: a known brand in the name, or a website or listed brand shared by 10 or more stores. */
export function isChain(listing: Listing, storesAlike: number) {
  return (
    storesAlike >= 10 || GROCERY_CHAINS.test(listing.name) || FUEL.test(listing.name) || NATURAL_CHAINS.test(listing.name) ||
    /\b(7\s*-?\s*(?:11|eleven)|circle k|quik stop|kwik trip|wawa|sheetz|racetrac|casey'?s)\b/i.test(listing.name)
  );
}

export function leadTypesOf(listing: Listing, chain: boolean): LeadType[] {
  const { name, category } = listing;
  const types: LeadType[] = [];
  if (NEVER_A_LEAD.test(name)) return types;
  const liquorName = /\b(liquors?|package store|wines? (?:&|and|n) (?:spirits|liquors?)|spirits (?:&|and) wines?|bottle shop)\b/i.test(name);

  if (!NOT_A_STOP.test(name)) {
    const named = FUEL.test(name) || CONVENIENCE.test(name);
    if (
      (category === "convenience_store" && !(liquorName && !CONVENIENCE.test(name))) ||
      category === "gas_station" || category === "truck_stop" ||
      (category === "fueling_station" && named) ||
      (category === "grocery_store" && CONVENIENCE.test(name))
    ) {
      types.push("C-Stores");
    }
  }
  if (
    (/^(liquor_store|beer_wine_spirits_store)$/.test(category) && !ALCOHOL_FREE.test(name)) ||
    (liquorName && RETAIL.test(category) && !ALCOHOL_FREE.test(name))
  ) {
    types.push("Liquor Store");
  }
  if (
    /^(tobacco_shop|smoke_and_vape_store)$/.test(category) ||
    (RETAIL.test(category) && /\b(smoke ?shop|head ?shop|vapes?|vapor|tobacco|smokes|cigars?)\b/i.test(name))
  ) {
    types.push("Smoke/Head Shop");
  }
  if (/\bkava(?![knrl])/i.test(name) || /\bnakamal\b/i.test(name)) {
    // Kava also means coffee in several languages.
    const coffee = CAFES.test(category) && /\bkava\s*(coffee|caf[eé]|kaf\w*|haus|house|roast\w*|espresso)\b/i.test(name) && !/\b(bar|kratom|lounge)\b/i.test(name);
    if (!coffee && (RETAIL.test(category) || DRINKS.test(category) || CAFES.test(category) || /restaurant|beverage|kava/.test(category))) types.push("Kava Bars");
  }
  const foodMarket = category === "specialty_foods_store" && /\b(markets?|foods|grocer\w*|co-?op|provisions|natural|organics?)\b/i.test(name);
  if ((GROCERY.test(category) || foodMarket) && !liquorName && !NOT_GROCERY.test(name) && !CONVENIENCE.test(name)) {
    if (NATURAL_CHAINS.test(name)) types.push("Natural Chain Grocery");
    else if (chain) types.push("Conventional Grocery");
    else types.push("Independent Grocery");
  }
  if (
    /^(vitamin_and_supplement_store|health_food_store)$/.test(category) ||
    (RETAIL.test(category) && /\b(kratom|cbd|hemp|botanicals?|apothecary|herbal)\b/i.test(name))
  ) {
    types.push("Alternative Health");
  }
  if (/^(coffee_shop|cafe|tea_room|bubble_tea_shop)$/.test(category)) types.push("Cafe/Coffee Shop");
  if (DRINKS.test(category) && category !== "hookah_bar") types.push("On-Premise");
  if (ALCOHOL_FREE.test(name) && (RETAIL.test(category) || DRINKS.test(category) || CAFES.test(category))) types.push("Non-Alcoholic Bottle Shop");
  return types;
}

export type Landmark = "gym" | "grocery" | "yoga" | "kava" | "smoke";

/** The landmark a listing is, for "distance to the nearest". */
export function landmarkOf(listing: Pick<Listing, "name" | "category">): Landmark | null {
  const { name, category } = listing;
  if (/\bkava/i.test(name) && /bar|lounge|tea|cafe|coffee|beverage|restaurant|pub|juice/.test(category)) return "kava";
  if (/^(gym|boxing_gym)$/.test(category)) return "gym";
  if (category === "yoga_studio") return "yoga";
  if (/grocery_store$|supermarket/.test(category)) return "grocery";
  if (/^(tobacco_shop|smoke_and_vape_store)$/.test(category)) return "smoke";
  return null;
}

export function kindsMask(types: readonly LeadType[]) {
  return types.reduce((mask, type) => mask | (1 << LEAD_TYPES.indexOf(type)), 0);
}

export function typeBit(type: LeadType) {
  return 1 << LEAD_TYPES.indexOf(type);
}
