import {
  blankToNull,
  hubspotResolvedIndustryType,
  isoDate,
  normalizeAccountName,
} from "@/lib/sources/fields";
import { contactFullName, pickPrimaryContact } from "@/lib/sources/hubspot-contacts";
import { classifyHubSpotChannelOrder } from "@/lib/sources/hubspot-channel-orders";
import { pullHubSpotTickets } from "@/lib/sources/hubspot-tickets";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { emptyPull } from "@/lib/sources/persist";
import type { HubSpotContactDraft, PullResult } from "@/lib/sources/types";

const COMPANY_PROPERTIES = [
  "name",
  "industry_type",
  "industry",
  "type",
  "customer_type",
  "ordering_method",
  "address",
  "city",
  "state",
  "distributor_territory",
  "dsd_distributor",
];

const OPTIONAL_COMPANY_PROPERTIES = [
  "dsd_distributor",
  "distributor_territory",
  "ordering_method",
  "customer_type",
  "type",
  "industry_type",
  "industry",
];

type HubSpotPage = {
  results?: {
    id: string;
    properties?: Record<string, string | null>;
  }[];
  paging?: { next?: { after?: string } };
};

export async function pullHubSpot(): Promise<PullResult> {
  const token = process.env.HUBSPOT_ACCESS_TOKEN ?? "";
  const result = emptyPull("");

  let ticketNote = "";
  try {
    const ticketPull = await pullHubSpotTickets(token);
    result.hubspotTickets = ticketPull.tickets;
    result.hubspotTicketPipelines = ticketPull.pipelines;
    for (const ticket of ticketPull.tickets) {
      result.raw.push({ kind: "reference", externalId: ticket.externalId, payload: { type: "ticket", id: ticket.externalId } });
    }
    ticketNote = ` ${ticketPull.message}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "HubSpot tickets could not be read.";
    ticketNote = ` ${message}`;
  }

  const companies = await listObjects(token, "companies", COMPANY_PROPERTIES);

  for (const company of companies.rows) {
    const properties = company.properties ?? {};
    const name = blankToNull(normalizeAccountName(properties.name));
    if (!name) continue;
    const methodText = properties.ordering_method;
    result.accounts.push({
      externalId: company.id,
      name,
      address: blankToNull([properties.address, properties.city, properties.state].filter(Boolean).join(", ")),
      region: blankToNull(properties.state),
      industryType: hubspotResolvedIndustryType(properties),
      customerType: blankToNull(properties.type) ?? blankToNull(properties.customer_type),
      orderingMethod: blankToNull(methodText),
      distributorTerritory: blankToNull(properties.distributor_territory),
      dsdPartner: blankToNull(properties.dsd_distributor),
    });
    result.raw.push({ kind: "reference", externalId: company.id, payload: company });
  }

  let orderNote = "HubSpot orders were not available on this portal.";
  try {
    const orders = await listObjects(token, "orders", [
      "hs_order_name",
      "hs_total_price",
      "hs_currency_code",
      "hs_external_order_id",
      "hs_createdate",
    ]);
    const companies = await companyIdsForOrders(
      token,
      orders.rows.map((order) => order.id),
    );
    const partnerByCompany = new Map(
      result.accounts.map((account) => [account.externalId, account.dsdPartner ?? ""]),
    );
    let kept = 0;
    for (const order of orders.rows) {
      const properties = order.properties ?? {};
      const channel = classifyHubSpotChannelOrder(properties.hs_order_name);
      if (!channel) continue;
      const companyId = companies.get(order.id) ?? null;
      const partnerName = companyId ? partnerByCompany.get(companyId) : "";
      const created = properties.hs_createdate ?? "";
      result.orders.push({
        externalId: properties.hs_external_order_id || order.id,
        accountExternalId: companyId,
        orderingMethod: channel.orderingMethod,
        direction: channel.direction,
        shipDate: isoDate(created),
        revenue: numberOrNull(properties.hs_total_price),
        currency: blankToNull(properties.hs_currency_code),
        tags: properties.hs_order_name ?? "",
        excludeFromDirect: true,
        partner: channel.orderingMethod === "DSD" && partnerName ? normalizePartnerName(partnerName) : "",
        lines: [],
      });
      result.raw.push({ kind: "sale", externalId: order.id, payload: order });
      kept += 1;
    }
    orderNote = `HubSpot returned ${orders.rows.length} orders. ${kept} are KEHE (#K-) or DSD-to-retailer (#DSD-) sales through. Other HubSpot orders stay off Sales Overview, which still reads Shopify.`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "HubSpot orders could not be read.";
    orderNote = message.includes("403")
      ? `${message} Add the crm.objects.orders.read scope on the HubSpot private app, then sync HubSpot again.`
      : message;
  }

  const companyIds = result.accounts.map((account) => account.externalId);
  let contactNote = "";
  try {
    result.hubspotContacts = await primaryContactsForCompanies(token, companyIds);
    contactNote = ` ${result.hubspotContacts.length} companies have a primary contact (lowest HubSpot contact id).`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "HubSpot contacts could not be read.";
    contactNote = ` ${message}`;
  }

  result.rowCount = result.accounts.length + result.orders.length + (result.hubspotContacts?.length ?? 0) + (result.hubspotTickets?.length ?? 0);
  const industryNote = companies.droppedIndustry
    ? " industry_type, type, or ordering_method is not a company property yet, so those fields were left blank."
    : " Industry Type uses industry_type, then standard industry when custom is blank. Customer Type uses type, not HubSpot's default Industry.";
  result.message = `HubSpot returned ${result.accounts.length} companies. ${orderNote}${industryNote}${contactNote}${ticketNote}`;
  return result;
}

async function primaryContactsForCompanies(token: string, companyIds: string[]): Promise<HubSpotContactDraft[]> {
  const byCompany = new Map<string, { id: string }[]>();
  for (let index = 0; index < companyIds.length; index += 100) {
    const group = companyIds.slice(index, index + 100);
    const response = await fetch("https://api.hubapi.com/crm/v4/associations/companies/contacts/batch/read", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error(`HubSpot refused the contact association read (${response.status}).`);
    }
    if (!response.ok) throw new Error(`HubSpot contact associations failed (${response.status}).`);
    const body = (await response.json()) as {
      results?: { from?: { id?: string }; to?: { toObjectId?: number | string }[] }[];
    };
    for (const row of body.results ?? []) {
      const companyId = row.from?.id;
      if (!companyId) continue;
      const contacts = (row.to ?? [])
        .map((link) => (link.toObjectId == null ? "" : String(link.toObjectId)))
        .filter(Boolean)
        .map((id) => ({ id }));
      byCompany.set(String(companyId), contacts);
    }
  }

  const chosen = new Map<string, string>();
  for (const [companyId, contacts] of byCompany) {
    const primary = pickPrimaryContact(contacts);
    if (primary) chosen.set(primary.id, companyId);
  }

  const details = await readContacts(token, [...chosen.keys()]);
  const drafts: HubSpotContactDraft[] = [];
  for (const contact of details) {
    const companyExternalId = chosen.get(contact.id);
    if (!companyExternalId) continue;
    const fullName = contactFullName(contact.firstName, contact.lastName, contact.email);
    if (!fullName) continue;
    drafts.push({
      externalId: contact.id,
      companyExternalId,
      fullName,
      email: contact.email,
    });
  }
  return drafts;
}

async function readContacts(token: string, contactIds: string[]) {
  const rows: { id: string; firstName: string | null; lastName: string | null; email: string | null }[] = [];
  for (let index = 0; index < contactIds.length; index += 100) {
    const group = contactIds.slice(index, index + 100);
    const response = await fetch("https://api.hubapi.com/crm/v3/objects/contacts/batch/read", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        properties: ["firstname", "lastname", "email"],
        inputs: group.map((id) => ({ id })),
      }),
    });
    if (!response.ok) throw new Error(`HubSpot contacts request failed (${response.status}).`);
    const body = (await response.json()) as {
      results?: { id?: string; properties?: Record<string, string | null> }[];
    };
    for (const row of body.results ?? []) {
      if (!row.id) continue;
      const properties = row.properties ?? {};
      rows.push({
        id: String(row.id),
        firstName: properties.firstname ?? null,
        lastName: properties.lastname ?? null,
        email: properties.email ?? null,
      });
    }
  }
  return rows;
}

async function listObjects(token: string, object: string, properties: string[]) {
  const rows: NonNullable<HubSpotPage["results"]> = [];
  let droppedIndustry = false;
  let after: string | null = null;
  let activeProperties = properties;

  for (let page = 0; page < 200; page += 1) {
    const url = new URL(`https://api.hubapi.com/crm/v3/objects/${object}`);
    url.searchParams.set("limit", "100");
    url.searchParams.set("properties", activeProperties.join(","));
    if (after) url.searchParams.set("after", after);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401 || response.status === 403) {
      throw new Error(`HubSpot refused the ${object} read (${response.status}).`);
    }
    if (response.status === 400) {
      const optional = OPTIONAL_COMPANY_PROPERTIES.find((name) => activeProperties.includes(name));
      if (optional) {
        if (optional === "industry_type") droppedIndustry = true;
        activeProperties = activeProperties.filter((name) => name !== optional);
        page -= 1;
        continue;
      }
    }
    if (response.status === 404 || response.status === 403) {
      throw new Error(`HubSpot ${object} are not available (${response.status}).`);
    }
    if (!response.ok) throw new Error(`HubSpot ${object} request failed (${response.status}).`);
    const body = (await response.json()) as HubSpotPage;
    rows.push(...(body.results ?? []));
    after = body.paging?.next?.after ?? null;
    if (!after) break;
  }

  return { rows, droppedIndustry };
}

async function companyIdsForOrders(token: string, orderIds: string[]) {
  const map = new Map<string, string>();
  for (let index = 0; index < orderIds.length; index += 100) {
    const group = orderIds.slice(index, index + 100);
    const response = await fetch("https://api.hubapi.com/crm/v4/associations/orders/companies/batch/read", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (!response.ok) break;
    const body = (await response.json()) as {
      results?: { from?: { id?: string }; to?: { toObjectId?: number | string }[] }[];
    };
    for (const row of body.results ?? []) {
      const orderId = row.from?.id;
      const companyId = row.to?.[0]?.toObjectId;
      if (orderId && companyId != null) map.set(String(orderId), String(companyId));
    }
  }
  return map;
}

function numberOrNull(value: string | null | undefined) {
  if (!value) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}
