import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import { asRows, str } from "@/lib/directory/db-access";
import { distributorHref } from "@/lib/directory/links";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";

/** Distributor page of each configured DSD partner, by partner slug. Matched by HubSpot company ID only. */
export async function loadPartnerHrefs(): Promise<Record<string, string>> {
  if (!hasDatabase() || !getSql()) return {};
  try {
    return await cachedPartnerHrefs();
  } catch {
    return {};
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedPartnerHrefs(): Promise<Record<string, string>> {
  return dataGeneration().then((generation) => cachedPartnerHrefsFor(generation));
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the version only keys the saved result
async function cachedPartnerHrefsFor(generation: number): Promise<Record<string, string>> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const rows = asRows(
    await sql.query(
      `SELECT id::text AS id, external_id FROM accounts
       WHERE organization_id = $1 AND source = 'hubspot' AND external_id = ANY($2::text[])`,
      [organizationId, DSD_PARTNER_CONFIG.map((partner) => partner.companyId)],
    ),
  );
  const ids = new Map(rows.map((row) => [str(row.external_id), str(row.id)]));
  return Object.fromEntries(
    DSD_PARTNER_CONFIG.flatMap((partner) => {
      const id = ids.get(partner.companyId);
      return id ? [[partner.slug, distributorHref(id)]] : [];
    }),
  );
}
