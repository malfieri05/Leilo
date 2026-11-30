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
  /** Latest paid Shopify order ship date when the door matches a synced account name or address. */
  lastShip?: string | null;
  accountId?: string | null;
  commerce?: import("@/lib/door-commerce").DoorCommerceSnapshot | null;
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
