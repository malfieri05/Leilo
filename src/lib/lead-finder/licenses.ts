import { inflateRawSync } from "node:zlib";
import type { LicenseState } from "@/config/lead-finder";
import type { Sql } from "@/lib/db";
import { parseCsv } from "@/lib/lead-finder/csv";
import { addressKey } from "@/lib/lead-finder/match";

/** Official, free state files of active licenses to sell liquor to take away. No key or account is needed. */

export type License = { number: string; key: string; name: string; type: string; expires: string | null };

type StateFile = {
  agency: string;
  /** What the file's licenses are called, for the table and the info tip. */
  kind: string;
  read: (today: string) => Promise<License[]>;
};

const socrata = (host: string, id: string, where: string) =>
  fetchText(`https://${host}/resource/${id}.csv?$limit=50000&$where=${encodeURIComponent(where)}`);

export const LICENSE_FILES: Record<LicenseState, StateFile> = {
  FL: {
    agency: "Florida DBPR",
    kind: "Package store",
    read: async () =>
      parseCsv(await fetchText("https://www2.myfloridalicense.com/sto/file_download/extracts/bd4006lic.csv", "latin1"))
        // Series ending in PS sells by the package; the 3 family is liquor. Status 20 is current.
        .filter((row) => row["Primary Status"] === "20" && /^3.*PS$/.test(row.Series))
        .map((row) => license(row["License Number"], row["Location Address 1"], row["Location ZIP"], row.DBA || row["Owner Name"], `Package store (${row.Series})`, row["Expiration Date"])),
  },
  CA: {
    agency: "California ABC",
    kind: "Off-sale",
    read: async () =>
      // The first line is a note with the date.
      parseCsv(await fetchZipped("https://www.abc.ca.gov/wp-content/uploads/DailyExport-CSV.zip"), 1)
        .filter((row) => row["Lic or App"] === "LIC" && row["Type Status"] === "ACTIVE" && /^2[01]$/.test(row["License Type"]))
        .map((row) =>
          license(`${row["License Type"]}-${row["File Number"]}`, row["Prem Addr 1"], row["Prem Zip"], row["DBA Name"] || row["Primary Name"],
            row["License Type"] === "21" ? "Off-sale general (21)" : "Off-sale beer and wine (20)", row["Expir Date"])),
  },
  TX: {
    agency: "Texas TABC",
    kind: "Package store",
    read: async () =>
      parseCsv(await socrata("data.texas.gov", "7hf9-qc9f", "license_type='P' AND primary_status='Active'"))
        .map((row) => license(row.license_id, row.address, row.zip, row.trade_name || row.owner, "Package store (P)", row.expiration_date)),
  },
  NY: {
    agency: "New York State Liquor Authority",
    kind: "Liquor store",
    read: async () =>
      parseCsv(await socrata("data.ny.gov", "9s3h-dpkz", "class='0100'"))
        .map((row) => license(row.licensepermitid, row.actualaddressofpremises, row.zipcode, row.dba || row.legalname, "Liquor store", row.expirationdate)),
  },
  CO: {
    agency: "Colorado Liquor Enforcement Division",
    kind: "Retail liquor store",
    read: async () =>
      parseCsv(await socrata("data.colorado.gov", "ier5-5ms2", "license_type like '%iquor%'"))
        .filter((row) => /retail liquor store|liquor.licensed drug/i.test(row.license_type))
        .map((row) => license(row.license_number, row.street_address, row.zip, row.doing_business_as || row.licensee_name, row.license_type.replace(/\s*\((city|county)\)/i, ""), row.expiration)),
  },
};

function license(number: string, address: string, zip: string, name: string, type: string, expires: string): License {
  return { number: number?.trim() ?? "", key: addressKey(address, zip) ?? "", name: name?.trim() ?? "", type, expires: isoDay(expires) };
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 09/30/2027, 31-JAN-2027 and 2027-01-31T00:00:00 as 2027-01-31. */
export function isoDay(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const named = /^(\d{1,2})-([A-Z]{3})-(\d{4})/i.exec(text);
  if (named) {
    const month = MONTHS.indexOf(named[2].toUpperCase()) + 1;
    return month ? `${named[3]}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}` : null;
  }
  return /^\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? null;
}

async function fetchBytes(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchText(url: string, encoding: BufferEncoding = "utf8") {
  return (await fetchBytes(url)).toString(encoding);
}

/** The first file inside a zip. */
export function firstZippedFile(zip: Buffer): Buffer {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("The license file is not a zip file.");
  const entry = zip.readUInt32LE(end + 16);
  const method = zip.readUInt16LE(entry + 10);
  const size = zip.readUInt32LE(entry + 20);
  const local = zip.readUInt32LE(entry + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const data = zip.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data);
}

async function fetchZipped(url: string) {
  return firstZippedFile(await fetchBytes(url)).toString("latin1").replace(/^\u00ef\u00bb\u00bf/, "");
}

/** Fewer than this and the file is treated as broken, so a bad download never empties a state. */
const FEWEST = 500;

/** A file with less than this share of the saved licenses is treated as cut short. */
const KEEP_SHARE = 0.7;

/** Downloads one state's file and replaces its licenses in one step. The old ones stay if anything fails. */
export async function refreshLicenses(sql: Sql, state: LicenseState, by: string, today: string, force = false): Promise<number> {
  const seen = new Set<string>();
  const rows = (await LICENSE_FILES[state].read(today)).filter((row) => {
    const id = `${row.number} ${row.key}`;
    if (!row.number || !row.key || (row.expires && row.expires < today) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (rows.length < FEWEST) throw new Error(`${LICENSE_FILES[state].agency}'s file had only ${rows.length} active licenses, so the saved ones were kept.`);
  const [before] = await sql`SELECT row_count FROM lead_sources WHERE key = ${`license-${state}`}`;
  if (!force && before && rows.length < Number(before.row_count) * KEEP_SHARE) {
    throw new Error(`${LICENSE_FILES[state].agency}'s file had ${rows.length} active licenses, far fewer than the ${before.row_count} saved, so the saved ones were kept.`);
  }
  await sql.transaction([
    sql`DELETE FROM lead_licenses WHERE state = ${state}`,
    sql`INSERT INTO lead_licenses (state, number, address_key, name, type, expires)
        SELECT ${state}, r.number, r.key, r.name, r.type, r.expires
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(number text, key text, name text, type text, expires date)`,
    sql`INSERT INTO lead_sources (key, data_date, row_count, loaded_by) VALUES (${`license-${state}`}, ${today}, ${rows.length}, ${by})
        ON CONFLICT (key) DO UPDATE SET data_date = excluded.data_date, row_count = excluded.row_count, loaded_by = excluded.loaded_by, loaded_at = now()`,
  ]);
  return rows.length;
}
