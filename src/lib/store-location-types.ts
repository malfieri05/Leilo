/** Door on the map or in the locator table. */
export type StoreLocation = {
  id: string | number;
  name: string;
  address: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
  channel?: string | null;
  website?: string | null;
  phone?: string | null;
  hours?: string | null;
  lastUpdated?: string | null;
  /** Latest paid order ship date (any channel). */
  lastShip?: string | null;
  accountId?: string | null;
  commerce?: import("@/lib/door-commerce").DoorCommerceSnapshot | null;
  /** Retailer Map (HubSpot locations): the location page, customer type and industry type. */
  href?: string | null;
  customerType?: import("@/lib/directory/types").DirectoryStatus | null;
  industryType?: string | null;
  /** Store of a self-distribution chain: customer type and last order are the chain's. */
  selfDistribution?: boolean;
  /** Retailer Map: average monthly revenue (src/lib/run-rate.ts). A self-distribution store's is the chain's ÷ its stores. */
  runRate?: { monthly: number; tooEarly: boolean } | null;
};

export type StoreLocationBundle = {
  locations: StoreLocation[];
  source: "sheet" | "snapshot";
  syncedAt: string | null;
  total: number;
};

export function storeRegionsFrom(locations: Pick<StoreLocation, "region">[]) {
  return [...new Set(locations.map((store) => store.region).filter(Boolean))].sort();
}
