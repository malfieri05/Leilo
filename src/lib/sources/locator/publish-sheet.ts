import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError } from "@/lib/db";
import {
  attachAccountDataToLocations,
  doorOrderedWithin,
  loadAccountDoorIndex,
} from "@/lib/door-order-activity";
import type { StoreLocation } from "@/lib/store-location-types";
import { resolveSheetTitle } from "@/lib/sources/google-sheets/sheet-values";
import { writeSheetValues } from "@/lib/sources/google/sheets-write";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";
import { locatorPublishTabHint, storeLocatorActiveDays } from "@/lib/sources/locator/config";

export type PublishStoreLocatorResult = { ok: true; message: string } | { ok: false; message: string };

const EXPORT_HEADERS = [
  "Title",
  "Address",
  "City",
  "State",
  "Latitude",
  "Longitude",
  "Website",
  "Phone",
  "Categories",
  "Last order",
  "ARK published",
] as const;

export async function publishStoreLocatorToSheet(): Promise<PublishStoreLocatorResult> {
  if (!hasDatabase()) return { ok: false, message: "DATABASE_URL is not set." };
  const sheetId = process.env.GOOGLE_SHEET_LOCATOR_ID?.trim();
  if (!sheetId) return { ok: false, message: "Set GOOGLE_SHEET_LOCATOR_ID before publishing." };

  const sql = getSql();
  if (!sql) return { ok: false, message: "Database is not available." };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const doors = await loadDoors(sql, organizationId);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const activeDays = storeLocatorActiveDays();
    const index = await loadAccountDoorIndex(sql, organizationId);
    const enriched = attachAccountDataToLocations(doors, index, new Map());
    const eligible = enriched.filter((door) => doorOrderedWithin(door.lastShip, today, activeDays));
    if (eligible.length === 0) {
      return {
        ok: false,
        message: `No doors matched a paid order in the last ${activeDays} days. Sync orders, then try again.`,
      };
    }

    const publishedAt = new Date().toISOString();
    const values = [EXPORT_HEADERS.slice(), ...eligible.map((door) => rowForSheet(door, publishedAt))];

    const account = readServiceAccount();
    const token = await googleAccessToken(account, [GOOGLE_SCOPE.sheetsWrite, GOOGLE_SCOPE.drive]);
    const tab = await resolveSheetTitle(token, sheetId, locatorPublishTabHint());
    const escaped = tab.replace(/'/g, "''");
    const endRow = Math.max(values.length, 1);
    const range = `'${escaped}'!A1:K${endRow}`;

    await writeSheetValues(token, sheetId, range, values);

    return {
      ok: true,
      message: `Wrote ${eligible.length} door(s) to "${tab}" (orders in the last ${activeDays} days, all channels). Share the sheet with Editor access for the service account.`,
    };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}

async function loadDoors(sql: ReturnType<typeof getSql>, organizationId: string): Promise<StoreLocation[]> {
  if (!sql) return [];
  const rows = await sql.query(
    `SELECT door_key, name, address, city, region, channel, website, phone, hours, lat, lng, last_updated
     FROM store_locator_doors
     WHERE organization_id = $1
     ORDER BY region, city, name`,
    [organizationId],
  );
  const records = Array.isArray(rows) ? rows : [];
  return records.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: String(row.door_key ?? ""),
      name: String(row.name ?? ""),
      address: String(row.address ?? ""),
      city: String(row.city ?? ""),
      region: String(row.region ?? ""),
      lat: row.lat == null ? NaN : Number(row.lat),
      lng: row.lng == null ? NaN : Number(row.lng),
      channel: row.channel ? String(row.channel) : null,
      website: row.website ? String(row.website) : null,
      phone: row.phone ? String(row.phone) : null,
      hours: row.hours ? String(row.hours) : null,
      lastUpdated: row.last_updated ? String(row.last_updated) : null,
    };
  });
}

function rowForSheet(door: StoreLocation, publishedAt: string) {
  const lat = Number.isFinite(door.lat) ? String(door.lat) : "";
  const lng = Number.isFinite(door.lng) ? String(door.lng) : "";
  const published = publishedAt.slice(0, 19).replace("T", " ");
  return [
    door.name,
    door.address,
    door.city,
    door.region,
    lat,
    lng,
    door.website ?? "",
    door.phone ?? "",
    door.channel ?? "",
    door.lastShip ?? "",
    published,
  ];
}