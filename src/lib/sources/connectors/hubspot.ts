import { resolveDsdPartner } from "@/config/dsd-partners";
import {
  blankToNull,
  hubspotResolvedIndustryType,
  normalizeAccountName,
} from "@/lib/sources/fields";
import {
  CONTACT_READ_PROPERTIES,
  contactPropertiesWithoutEmail,
  contactReadForbiddenMessage,
  formatHubSpotFailure,
  hubspotAccessToken,
  hubspotAssociationsUrl,
  hubspotAuthHeaders,
  hubspotFetchWithRetry,
  hubspotObjectsUrl,
  propertiesAfterSearch400,
  readHubSpotError,
} from "@/lib/sources/hubspot-api";
import { contactFullName, pickPrimaryContact } from "@/lib/sources/hubspot-contacts";
import { classifyHubSpotOverviewOrder, isHubSpotFaireCompany, isHubSpotRepRallyCompany } from "@/lib/sources/hubspot-sales-segment";
import { listHubSpotOwners, pullHubSpotTickets, pullHubSpotTicketSlice } from "@/lib/sources/hubspot-tickets";
import {
  cursorObjectId,
  searchFiltersForState,
  type HubSpotSyncState,
} from "@/lib/sources/hubspot-sync-cursor";
import {
  HUBSPOT_ORDER_SEARCHES,
  ORDER_OPTIONAL_PROPERTIES,
  ORDER_READ_PROPERTIES,
  dsdPartnerFromHubSpotOrder,
  hubspotKeheFill,
  hubspotOrderMoney,
  hubspotOrderShipDate,
  hubspotPropertyDate,
  isHubSpotDsdReturn,
  pickHubSpotRetailerCompany,
  type HubSpotLinkedCompany,
  type HubSpotSearchFilter,
} from "@/lib/sources/hubspot-order-map";
import { mapHubSpotOrderLines, stampKeheCases, type HubSpotRawLineItem } from "@/lib/sources/hubspot-line-item-map";
import { oldDirectKind } from "@/lib/sources/hubspot-old-direct";
import { HUBSPOT_COMPANY_HIERARCHY_PROPERTIES, hubspotCompanyHierarchy } from "@/lib/sources/hubspot-company-hierarchy";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import { emptyPull } from "@/lib/sources/persist";
import type { AccountDraft, HubSpotContactDraft, LineDraft, PullResult } from "@/lib/sources/types";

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
  "territory",
  "distributor_territory",
  "dsd_partner",
  "dsd_distributor",
  "hubspot_owner_id",
  ...HUBSPOT_COMPANY_HIERARCHY_PROPERTIES,
];

const OPTIONAL_COMPANY_PROPERTIES = [
  ...HUBSPOT_COMPANY_HIERARCHY_PROPERTIES,
  "dsd_partner",
  "dsd_distributor",
  "territory",
  "distributor_territory",
  "ordering_method",
  "customer_type",
  "type",
  "industry_type",
  "industry",
  "hubspot_owner_id",
];

type HubSpotObjectRow = {
  id: string;
  properties?: Record<string, string | null>;
};

type HubSpotPage = {
  results?: HubSpotObjectRow[];
  paging?: { next?: { after?: string } };
  total?: number;
};

const COMPANY_LIST_PAGE_CAP = 200;
const ORDER_SEARCH_PAGE_LIMIT = 200;
const ORDER_SEARCH_PAGE_CAP = 400;
const ORDER_SEARCH_DELAY_MS = Number(process.env.HUBSPOT_ORDER_SEARCH_DELAY_MS ?? 180);
const LINE_ITEM_PROPERTIES = ["name", "quantity", "price", "amount", "hs_sku", "description"] as const;
const LINE_ITEM_OPTIONAL_PROPERTIES = ["hs_sku", "description", "amount"] as const;

export async function pullHubSpot(): Promise<PullResult> {
  const token = hubspotAccessToken();
  if (!token) {
    throw new Error("HUBSPOT_ACCESS_TOKEN is empty. Set it in .env.local and restart the dev server.");
  }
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
  const owners = await listHubSpotOwners(token);

  for (const company of companies.rows) {
    const account = accountFromCompany(company, owners, new Set(companies.properties));
    if (!account) continue;
    result.accounts.push(account);
    result.raw.push({ kind: "reference", externalId: company.id, payload: company });
  }

  let orderNote = "HubSpot orders were not available on this portal.";
  try {
    const orders = await listSalesOrders(token);
    const companyLinks = await companiesForOrders(
      token,
      orders.rows.map((order) => order.id),
    );
    const companyById = new Map(
      result.accounts.map((account) => [
        account.externalId,
        { name: account.name, industryType: account.industryType, dsdPartner: account.dsdPartner ?? "" },
      ]),
    );
    const missingCompanyOrderIds = orders.rows
      .filter((order) => (companyLinks.get(order.id) ?? []).length === 0)
      .map((order) => order.id);
    const companiesFromContacts = await companyIdsFromOrderContacts(token, missingCompanyOrderIds);
    const lineItems = await lineItemsForOrders(
      token,
      orders.rows.map((order) => order.id),
    );

    let kept = 0;
    let unclassified = 0;
    let returns = 0;
    for (const order of orders.rows) {
      const properties = order.properties ?? {};
      const linked = (companyLinks.get(order.id) ?? [])
        .map((id) => {
          const profile = companyById.get(id);
          if (!profile) return null;
          return { id, name: profile.name, industryType: profile.industryType } satisfies HubSpotLinkedCompany;
        })
        .filter((row): row is HubSpotLinkedCompany => Boolean(row));
      const orderKey = properties.kehe_order_key || properties.dsd_order_key || null;
      const companyId = retailerCompanyId(linked, orderKey, companiesFromContacts.get(order.id), (id) => companyById.get(id)?.name);
      const profile = companyId ? companyById.get(companyId) : undefined;
      const classified = classifyHubSpotOverviewOrder({
        orderName: properties.hs_order_name,
        companyName: profile?.name ?? null,
        companyIndustryType: profile?.industryType ?? null,
        sourceStore: properties.hs_source_store,
        tags: properties.hs_tags,
      });
      if (classified.segment === "ignore") continue;
      const partnerName = hubspotThroughPartner(properties, profile?.dsdPartner, classified.orderingMethod, classified.direction);
      const orderName = properties.hs_order_name ?? "";
      const amounts = hubspotDraftAmounts(properties, orderName, lineItems.get(order.id), classified.orderingMethod, classified.direction);
      const returned = isHubSpotDsdReturn(orderName, properties.hs_pipeline_stage);
      if (returned) returns += 1;
      const tagParts = [
        orderName,
        classified.reviewReason,
        returned ? "return" : "",
        blankToNull(properties.hs_source_store),
        blankToNull(properties.hs_tags),
      ].filter(Boolean);
      result.orders.push({
        externalId: properties.hs_external_order_id || order.id,
        accountExternalId: companyId,
        orderingMethod: classified.orderingMethod,
        direction: classified.direction,
        shipDate: hubspotOrderShipDate(properties),
        revenue: amounts.revenue,
        shippingCost: amounts.shippingCost,
        currency: blankToNull(properties.hs_currency_code),
        tags: tagParts.join(" | "),
        excludeFromDirect: classified.excludeFromDirect,
        partner: partnerName,
        ...dsdPartnerFields(properties, profile?.dsdPartner, classified.orderingMethod, classified.direction),
        shipRegion: normalizeStateCode(properties.hs_shipping_address_state),
        shipCity: blankToNull(properties.hs_shipping_address_city),
        ...orderFillFields(properties),
        hubspotObjectId: order.id,
        hubspotOrderName: blankToNull(orderName),
        lines: amounts.lines,
      });
      result.raw.push({ kind: "sale", externalId: order.id, payload: order });
      kept += 1;
      if (classified.segment === "unclassified") unclassified += 1;
    }
    orderNote = salesOrderNote(orders, kept, unclassified, returns);
  } catch (error) {
    const message = error instanceof Error ? error.message : "HubSpot orders could not be read.";
    orderNote = message.includes("403")
      ? `${message} Add the crm.objects.orders.read scope on the HubSpot private app, then sync HubSpot again.`
      : message;
  }

  const companyIds = result.accounts.map((account) => account.externalId);
  let contactNote = "";
  try {
    const contacts = await primaryContactsForCompanies(token, companyIds);
    result.hubspotContacts = contacts.drafts;
    contactNote = ` ${contacts.drafts.length} companies have a primary contact (lowest HubSpot contact id).`;
    if (contacts.emailSkipped) {
      contactNote +=
        " Contact email was skipped. Add crm.objects.contacts.sensitive.read.v2 and regenerate the token to include email.";
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "HubSpot contacts could not be read.";
    contactNote = ` ${message}`;
  }

  result.rowCount = result.accounts.length + result.orders.length + (result.hubspotContacts?.length ?? 0) + (result.hubspotTickets?.length ?? 0);
  const industryNote = companies.droppedIndustry
    ? " industry_type, type, or ordering_method is not a company property yet, so those fields were left blank."
    : " Industry Type uses industry_type only. Customer Type uses type, not HubSpot's default Industry.";
  result.message = `HubSpot returned ${result.accounts.length} companies. ${orderNote}${industryNote}${contactNote}${ticketNote}`;
  return result;
}

async function primaryContactsForCompanies(
  token: string,
  companyIds: string[],
): Promise<{ drafts: HubSpotContactDraft[]; emailSkipped: boolean }> {
  const byCompany = new Map<string, { id: string }[]>();
  for (let index = 0; index < companyIds.length; index += 100) {
    const group = companyIds.slice(index, index + 100);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl("companies", "contacts"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      const formatted = formatHubSpotFailure("HubSpot refused the contact association read", response.status, errorBody);
      const hint = formatted.includes("Missing scopes")
        ? " Regenerate the private app token after adding scopes."
        : " Add crm.objects.contacts.read on the private app and regenerate the token.";
      throw new Error(`${formatted}${hint}`);
    }
    if (!response.ok && response.status !== 207) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot contact associations failed", response.status, errorBody));
    }
    const body = (await response.json()) as AssociationBatch;
    for (const row of body.results ?? []) {
      const companyId = row.from?.id;
      if (!companyId) continue;
      const contacts = associationTargetIds(row).map((id) => ({ id }));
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
  for (const contact of details.rows) {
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
  return { drafts, emailSkipped: details.emailSkipped };
}

export async function hubspotContactsForCompanies(token: string, companyIds: string[]) {
  return primaryContactsForCompanies(token, companyIds);
}

async function readContacts(token: string, contactIds: string[]) {
  const rows: { id: string; firstName: string | null; lastName: string | null; email: string | null }[] = [];
  let properties: string[] = [...CONTACT_READ_PROPERTIES];
  let emailSkipped = false;
  for (let index = 0; index < contactIds.length; index += 100) {
    const group = contactIds.slice(index, index + 100);
    let response = await hubspotFetchWithRetry(hubspotObjectsUrl("contacts", "/batch/read"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        properties,
        inputs: group.map((id) => ({ id })),
      }),
    });
    if (response.status === 403) {
      const errorBody = await readHubSpotError(response);
      const withoutEmail = contactPropertiesWithoutEmail(properties);
      if (withoutEmail) {
        properties = withoutEmail;
        emailSkipped = true;
        response = await hubspotFetchWithRetry(hubspotObjectsUrl("contacts", "/batch/read"), {
          method: "POST",
          headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
          body: JSON.stringify({
            properties,
            inputs: group.map((id) => ({ id })),
          }),
        });
      }
      if (!response.ok) {
        const retryBody = response.bodyUsed ? errorBody : await readHubSpotError(response);
        throw new Error(contactReadForbiddenMessage(response.status, retryBody));
      }
    } else if (!response.ok) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot contacts request failed", response.status, errorBody));
    }
    const body = (await response.json()) as {
      results?: { id?: string; properties?: Record<string, string | null> }[];
    };
    for (const row of body.results ?? []) {
      if (!row.id) continue;
      const fields = row.properties ?? {};
      rows.push({
        id: String(row.id),
        firstName: fields.firstname ?? null,
        lastName: fields.lastname ?? null,
        email: fields.email ?? null,
      });
    }
  }
  return { rows, emailSkipped };
}

async function listSalesOrders(token: string) {
  const byId = new Map<string, HubSpotObjectRow>();
  const hits: { label: string; found: number; added: number; total: number | null; capped: boolean }[] = [];
  let properties: string[] = [...ORDER_READ_PROPERTIES];

  for (const search of HUBSPOT_ORDER_SEARCHES) {
    const found = await searchOrdersExhaustive(token, search.filters, properties);
    properties = found.properties;
    let added = 0;
    for (const row of found.rows) {
      if (byId.has(row.id)) continue;
      byId.set(row.id, row);
      added += 1;
    }
    hits.push({
      label: search.label,
      found: found.rows.length,
      added,
      total: found.reportedTotal,
      capped: found.capped,
    });
  }

  return { rows: [...byId.values()], hits };
}

function salesOrderNote(
  orders: Awaited<ReturnType<typeof listSalesOrders>>,
  kept: number,
  unclassified: number,
  returns: number,
) {
  const parts = orders.hits
    .filter((hit) => hit.found > 0 || (hit.total ?? 0) > 0)
    .map((hit) => {
      const cap = hit.capped ? " (page cap)" : "";
      const total = hit.total != null && hit.total !== hit.found ? ` of ${hit.total}` : "";
      return `${hit.found}${total} ${hit.label}${cap}`;
    });
  const searched = parts.length ? ` Searched ${parts.join("; ")}.` : "";
  const returnNote = returns > 0 ? ` ${returns} are DSD returns.` : "";
  return `HubSpot returned ${orders.rows.length} distinct sales orders.${searched} ${kept} match Sales Overview prefixes, Source Store, or RepRally and Faire tags (#B-, #K-, #DSD-, #U-). ${unclassified} are unclassified.${returnNote}`;
}

async function searchOrdersExhaustive(token: string, filters: HubSpotSearchFilter[], startProperties: string[]) {
  const rows: HubSpotObjectRow[] = [];
  let lastId = "0";
  let properties = startProperties;
  let propertyDrops = 0;
  let reportedTotal: number | null = null;
  let capped = false;

  for (let page = 0; page < ORDER_SEARCH_PAGE_CAP; page += 1) {
    if (page > 0) await sleep(ORDER_SEARCH_DELAY_MS);
    const response = await hubspotFetchWithRetry(hubspotObjectsUrl("orders", "/search"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        filterGroups: [
          {
            filters: [...filters, { propertyName: "hs_object_id", operator: "GT", value: lastId }],
          },
        ],
        sorts: [{ propertyName: "hs_object_id", direction: "ASCENDING" }],
        properties,
        limit: ORDER_SEARCH_PAGE_LIMIT,
      }),
    });
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot refused the order search", response.status, errorBody));
    }
    if (response.status === 400 && propertyDrops < ORDER_OPTIONAL_PROPERTIES.length + 2) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody, ORDER_OPTIONAL_PROPERTIES);
      if (next) {
        properties = next;
        propertyDrops += 1;
        page -= 1;
        continue;
      }
      throw new Error(formatHubSpotFailure("HubSpot order search failed", response.status, errorBody));
    }
    if (!response.ok) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot order search failed", response.status, errorBody));
    }
    const body = (await response.json()) as HubSpotPage;
    if (reportedTotal == null && typeof body.total === "number") reportedTotal = body.total;
    const pageRows = body.results ?? [];
    if (pageRows.length === 0) break;
    rows.push(...pageRows);
    const nextId = pageRows[pageRows.length - 1]?.id;
    if (!nextId || nextId === lastId) break;
    lastId = nextId;
    if (pageRows.length < ORDER_SEARCH_PAGE_LIMIT) break;
    if (page === ORDER_SEARCH_PAGE_CAP - 1) capped = true;
  }

  return { rows, properties, reportedTotal, capped };
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function listObjects(token: string, object: string, properties: string[]) {
  const rows: HubSpotObjectRow[] = [];
  let droppedIndustry = false;
  let after: string | null = null;
  let activeProperties = properties;

  for (let page = 0; page < COMPANY_LIST_PAGE_CAP; page += 1) {
    const url = new URL(hubspotObjectsUrl(object));
    url.searchParams.set("limit", "100");
    url.searchParams.set("properties", activeProperties.join(","));
    if (after) url.searchParams.set("after", after);
    const response = await hubspotFetchWithRetry(url.toString(), { headers: hubspotAuthHeaders(token) });
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure(`HubSpot refused the ${object} read`, response.status, errorBody));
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

  return { rows, droppedIndustry, properties: activeProperties };
}

type AssociationBatch = {
  results?: {
    from?: { id?: string };
    to?: { toObjectId?: number | string; id?: string | number }[];
  }[];
};

function associationTargetIds(row: NonNullable<AssociationBatch["results"]>[number]) {
  return (row.to ?? [])
    .map((link) => {
      if (link.toObjectId != null) return String(link.toObjectId);
      if (link.id != null) return String(link.id);
      return "";
    })
    .filter(Boolean);
}

async function lineItemsForOrders(token: string, orderIds: string[]) {
  const byOrder = new Map<string, HubSpotRawLineItem[]>();
  if (orderIds.length === 0) return byOrder;
  const idsByOrder = new Map<string, string[]>();
  const lineIds: string[] = [];
  for (let index = 0; index < orderIds.length; index += 100) {
    const group = orderIds.slice(index, index + 100);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl("orders", "line_items"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 401 || response.status === 403) return byOrder;
    if (!response.ok && response.status !== 207) continue;
    const body = (await response.json()) as AssociationBatch;
    for (const row of body.results ?? []) {
      const orderId = row.from?.id;
      if (!orderId) continue;
      const ids = associationTargetIds(row);
      if (!ids.length) continue;
      idsByOrder.set(String(orderId), ids);
      lineIds.push(...ids);
    }
  }
  const uniqueIds = [...new Set(lineIds)];
  if (uniqueIds.length === 0) return byOrder;
  const rowsById = await readLineItemsByIds(token, uniqueIds);
  for (const [orderId, ids] of idsByOrder) {
    const lines = ids.map((id) => rowsById.get(id)).filter((row): row is HubSpotRawLineItem => Boolean(row));
    if (lines.length) byOrder.set(orderId, lines);
  }
  return byOrder;
}

async function readLineItemsByIds(token: string, lineIds: string[]) {
  const rows = new Map<string, HubSpotRawLineItem>();
  let properties: string[] = [...LINE_ITEM_PROPERTIES];
  for (let index = 0; index < lineIds.length; index += 100) {
    const group = lineIds.slice(index, index + 100);
    let response = await hubspotFetchWithRetry(hubspotObjectsUrl("line_items", "/batch/read"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ properties, inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 400) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody, LINE_ITEM_OPTIONAL_PROPERTIES);
      if (next) {
        properties = next;
        index -= 100;
        continue;
      }
    }
    if (response.status === 401 || response.status === 403) return rows;
    if (!response.ok) continue;
    const body = (await response.json()) as { results?: HubSpotObjectRow[] };
    for (const row of body.results ?? []) {
      if (!row.id) continue;
      const parsed = rawLineItem(row);
      if (parsed) rows.set(row.id, parsed);
    }
  }
  return rows;
}

function rawLineItem(row: HubSpotObjectRow): HubSpotRawLineItem | null {
  const properties = row.properties ?? {};
  const name = (properties.name ?? properties.description ?? properties.hs_sku ?? "").trim();
  if (!name) return null;
  const quantity = numberOrNull(properties.quantity);
  const price = numberOrNull(properties.price);
  const amount = numberOrNull(properties.amount) ?? (quantity != null && price != null ? quantity * price : null);
  return { name, quantity, amount };
}

async function companiesForOrders(token: string, orderIds: string[]) {
  const map = new Map<string, string[]>();
  for (let index = 0; index < orderIds.length; index += 100) {
    const group = orderIds.slice(index, index + 100);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl("orders", "companies"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (!response.ok && response.status !== 207) continue;
    const body = (await response.json()) as AssociationBatch;
    for (const row of body.results ?? []) {
      const orderId = row.from?.id;
      if (!orderId) continue;
      map.set(String(orderId), associationTargetIds(row));
    }
  }
  return map;
}

async function companyIdsFromOrderContacts(token: string, orderIds: string[]) {
  const map = new Map<string, string>();
  if (orderIds.length === 0) return map;
  const contactsByOrder = new Map<string, string[]>();
  for (let index = 0; index < orderIds.length; index += 100) {
    const group = orderIds.slice(index, index + 100);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl("orders", "contacts"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 401 || response.status === 403) return map;
    if (!response.ok && response.status !== 207) continue;
    const body = (await response.json()) as AssociationBatch;
    for (const row of body.results ?? []) {
      const orderId = row.from?.id;
      if (!orderId) continue;
      const contacts = associationTargetIds(row);
      if (contacts.length) contactsByOrder.set(String(orderId), contacts);
    }
  }

  const contactIds = [...new Set([...contactsByOrder.values()].flat())];
  const companyByContact = new Map<string, string[]>();
  for (let index = 0; index < contactIds.length; index += 100) {
    const group = contactIds.slice(index, index + 100);
    const response = await hubspotFetchWithRetry(hubspotAssociationsUrl("contacts", "companies"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 401 || response.status === 403) return map;
    if (!response.ok && response.status !== 207) continue;
    const body = (await response.json()) as AssociationBatch;
    for (const row of body.results ?? []) {
      const contactId = row.from?.id;
      if (!contactId) continue;
      companyByContact.set(String(contactId), associationTargetIds(row));
    }
  }

  for (const [orderId, contacts] of contactsByOrder) {
    const companies = [...new Set(contacts.flatMap((id) => companyByContact.get(id) ?? []))];
    if (companies.length === 1 && companies[0]) map.set(orderId, companies[0]);
    else if (companies.length > 1 && companies[0]) map.set(orderId, companies[0]);
  }
  return map;
}

function numberOrNull(value: string | null | undefined) {
  if (!value) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export type HubSpotStreamPage = {
  accounts: AccountDraft[];
  orders: PullResult["orders"];
  hubspotContacts: HubSpotContactDraft[];
  hubspotTickets: NonNullable<PullResult["hubspotTickets"]>;
  hubspotTicketPipelines: NonNullable<PullResult["hubspotTicketPipelines"]>;
  exhausted: boolean;
  lastObjectId: string;
};

export async function fetchHubSpotStreamPage(
  token: string,
  state: HubSpotSyncState,
  deadlineMs: number,
  contactCompanyIds: string[],
  contactPageExhausted = contactCompanyIds.length < 300,
): Promise<HubSpotStreamPage> {
  const empty: HubSpotStreamPage = {
    accounts: [],
    orders: [],
    hubspotContacts: [],
    hubspotTickets: [],
    hubspotTicketPipelines: [],
    exhausted: false,
    lastObjectId: cursorObjectId(state.lastObjectId),
  };
  if (state.stream === "contacts") {
    if (contactCompanyIds.length === 0) return { ...empty, exhausted: true, lastObjectId: state.lastObjectId };
    const contacts = await hubspotContactsForCompanies(token, contactCompanyIds);
    return {
      ...empty,
      hubspotContacts: contacts.drafts,
      exhausted: contactCompanyIds.length === 0 || contactPageExhausted,
      lastObjectId: contactCompanyIds[contactCompanyIds.length - 1] ?? state.lastObjectId,
    };
  }
  if (state.stream === "tickets") {
    const tickets = await pullHubSpotTicketSlice(token, { state, deadlineMs });
    return {
      ...empty,
      hubspotTickets: tickets.tickets,
      hubspotTicketPipelines: tickets.pipelines,
      exhausted: tickets.exhausted,
      lastObjectId: tickets.lastObjectId,
    };
  }
  if (state.stream === "companies") {
    const found = await searchUntil(token, "companies", searchFiltersForState(state), [...COMPANY_PROPERTIES], OPTIONAL_COMPANY_PROPERTIES, cursorObjectId(state.lastObjectId), deadlineMs);
    const owners = await listHubSpotOwners(token);
    return {
      ...empty,
      accounts: found.rows.flatMap((row) => {
        const account = accountFromCompany(row, owners, new Set(found.properties));
        return account ? [account] : [];
      }),
      exhausted: found.exhausted,
      lastObjectId: found.lastId,
    };
  }
  const found = await searchUntil(token, "orders", searchFiltersForState(state), [...ORDER_READ_PROPERTIES], [...ORDER_OPTIONAL_PROPERTIES], cursorObjectId(state.lastObjectId), deadlineMs);
  // The old Direct searches are a little wider than the rule, so only the rows the rule accepts are read further.
  const rows = state.lane === "old_direct" ? found.rows.filter((row) => oldDirectKind(row.properties ?? {})) : found.rows;
  const drafts = await ordersFromRows(token, rows);
  return { ...empty, ...drafts, exhausted: found.exhausted, lastObjectId: found.lastId };
}

function retailerCompanyId(
  linked: HubSpotLinkedCompany[],
  orderKey: string | null,
  fromContacts: string | null | undefined,
  nameForId: (id: string) => string | null | undefined,
) {
  const id = pickHubSpotRetailerCompany(linked, orderKey) ?? fromContacts ?? null;
  if (!id) return null;
  const name = nameForId(id);
  if (isHubSpotRepRallyCompany(name) || isHubSpotFaireCompany(name)) return null;
  return id;
}

function linesForHubSpotOrder(
  orderName: string,
  revenue: number | null,
  productRevenue: number | null,
  raw: HubSpotRawLineItem[] | undefined,
): LineDraft[] {
  return mapHubSpotOrderLines({ orderName, revenue, productRevenue, lines: raw ?? null });
}

function hubspotDraftAmounts(
  properties: Record<string, string | null>,
  orderName: string,
  raw: HubSpotRawLineItem[] | undefined,
  orderingMethod: string,
  direction: string,
) {
  const money = hubspotOrderMoney(properties);
  let lines = linesForHubSpotOrder(orderName, money.revenue, money.productRevenue, raw);
  if (orderingMethod === "KEHE" && direction === "through") {
    lines = stampKeheCases(lines, money.casesOrdered, money.casesShipped);
  }
  return { revenue: money.revenue, shippingCost: money.shippingCost, lines };
}

function hubspotThroughPartner(
  properties: Record<string, string | null | undefined>,
  companyPartner: string | null | undefined,
  orderingMethod: string,
  direction: string,
) {
  if (direction !== "through" || (orderingMethod !== "DSD" && orderingMethod !== "KEHE")) return "";
  return dsdPartnerFromHubSpotOrder({
    orderPartner: blankToNull(properties.dsd_partner) ?? blankToNull(properties.dsd_distributor),
    sourceStore: properties.hs_source_store,
    dsdOrderKey: properties.dsd_order_key,
    companyPartner,
  });
}

function accountFromCompany(
  company: HubSpotObjectRow,
  owners: Map<string, string>,
  requested: ReadonlySet<string>,
): AccountDraft | null {
  const properties = company.properties ?? {};
  const name = blankToNull(normalizeAccountName(properties.name));
  if (!name) return null;
  const ownerId = blankToNull(properties.hubspot_owner_id);
  return {
    externalId: company.id,
    name,
    address: blankToNull([properties.address, properties.city, properties.state].filter(Boolean).join(", ")),
    region: blankToNull(properties.state),
    industryType: hubspotResolvedIndustryType(properties),
    customerType: blankToNull(properties.type) ?? blankToNull(properties.customer_type),
    orderingMethod: blankToNull(properties.ordering_method),
    distributorTerritory: blankToNull(properties.territory) ?? blankToNull(properties.distributor_territory),
    dsdPartner: blankToNull(properties.dsd_partner) ?? blankToNull(properties.dsd_distributor),
    ownerName: ownerId ? (owners.get(ownerId) ?? null) : null,
    ...hubspotCompanyHierarchy(company.id, properties, requested),
  };
}

async function ordersFromRows(token: string, rows: HubSpotObjectRow[]) {
  const companyLinks = await companiesForOrders(token, rows.map((order) => order.id));
  const missing = rows.filter((order) => (companyLinks.get(order.id) ?? []).length === 0).map((order) => order.id);
  const fromContacts = await companyIdsFromOrderContacts(token, missing);
  const companyIds = [...new Set([...companyLinks.values()].flat().concat([...fromContacts.values()]))];
  const owners = companyIds.length ? await listHubSpotOwners(token) : new Map<string, string>();
  const accounts = await readCompaniesByIds(token, companyIds, owners);
  const companyById = new Map(accounts.map((account) => [account.externalId, account]));
  const lineItems = await lineItemsForOrders(
    token,
    rows.map((order) => order.id),
  );
  const orders: PullResult["orders"] = [];
  for (const order of rows) {
    const properties = order.properties ?? {};
    const linked = (companyLinks.get(order.id) ?? [])
      .map((id) => {
        const profile = companyById.get(id);
        if (!profile) return null;
        return { id, name: profile.name, industryType: profile.industryType };
      })
      .filter((row): row is HubSpotLinkedCompany => Boolean(row));
    const oldDirect = oldDirectKind(properties) != null;
    const orderKey = properties.kehe_order_key || properties.dsd_order_key || null;
    const companyId = retailerCompanyId(linked, orderKey, fromContacts.get(order.id), (id) => companyById.get(id)?.name);
    const profile = companyId ? companyById.get(companyId) : undefined;
    const classified = classifyHubSpotOverviewOrder({
      orderName: properties.hs_order_name,
      companyName: profile?.name ?? null,
      companyIndustryType: profile?.industryType ?? null,
      sourceStore: properties.hs_source_store,
      tags: properties.hs_tags,
      oldDirect,
    });
    if (classified.segment === "ignore") continue;
    const partnerName = hubspotThroughPartner(properties, profile?.dsdPartner, classified.orderingMethod, classified.direction);
    const orderName = properties.hs_order_name ?? "";
    const amounts = hubspotDraftAmounts(properties, orderName, lineItems.get(order.id), classified.orderingMethod, classified.direction);
    const returned = isHubSpotDsdReturn(orderName, properties.hs_pipeline_stage);
    const tagParts = [orderName, classified.reviewReason, returned ? "return" : "", blankToNull(properties.hs_source_store), blankToNull(properties.hs_tags)].filter(Boolean);
    orders.push({
      externalId: properties.hs_external_order_id || order.id,
      accountExternalId: companyId,
      orderingMethod: classified.orderingMethod,
      direction: classified.direction,
      shipDate: hubspotOrderShipDate(properties),
      revenue: amounts.revenue,
      shippingCost: amounts.shippingCost,
      currency: blankToNull(properties.hs_currency_code),
      tags: tagParts.join(" | "),
      excludeFromDirect: classified.excludeFromDirect,
      partner: partnerName,
      ...dsdPartnerFields(properties, profile?.dsdPartner, classified.orderingMethod, classified.direction),
      shipRegion: normalizeStateCode(properties.hs_shipping_address_state),
      shipCity: blankToNull(properties.hs_shipping_address_city),
      ...orderFillFields(properties),
      hubspotObjectId: order.id,
      hubspotOrderName: blankToNull(orderName),
      oldDirect,
      lines: amounts.lines,
    });
  }
  return { accounts, orders };
}

/** Raw DSD label and store plus the configured partner they resolve to. DSD sales-through orders only. */
export function dsdPartnerFields(
  properties: Record<string, string | null | undefined>,
  companyPartner: string | null | undefined,
  orderingMethod: string,
  direction: string,
) {
  if (direction !== "through" || orderingMethod !== "DSD") return {};
  const label = blankToNull(properties.dsd_partner) ?? blankToNull(properties.dsd_distributor);
  const sourceStore = blankToNull(properties.hs_source_store);
  const resolved = resolveDsdPartner({ label, sourceStore, companyValue: companyPartner });
  return {
    dsdLabel: label,
    sourceStore,
    dsdPartnerKey: resolved?.slug ?? null,
    dsdPartnerCompanyId: resolved?.companyId ?? null,
    dsdRead: true,
  };
}

function orderFillFields(properties: Record<string, string | null>) {
  const fill = hubspotKeheFill(properties);
  return {
    fulfilledDate: hubspotPropertyDate(properties.fulfilled_date),
    fulfillmentRead: true,
    productOrdered: fill.productOrdered,
    productShipped: fill.productShipped,
    reportWeek: fill.reportWeek,
    pipelineId: fill.pipelineId,
    pipelineStage: fill.pipelineStage,
  };
}

async function readCompaniesByIds(token: string, companyIds: string[], owners: Map<string, string>) {
  const accounts: AccountDraft[] = [];
  let properties = [...COMPANY_PROPERTIES];
  for (let index = 0; index < companyIds.length; index += 100) {
    const group = companyIds.slice(index, index + 100);
    let response = await hubspotFetchWithRetry(hubspotObjectsUrl("companies", "/batch/read"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ properties, inputs: group.map((id) => ({ id })) }),
    });
    if (response.status === 400) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody, OPTIONAL_COMPANY_PROPERTIES);
      if (next) {
        properties = next;
        index -= 100;
        continue;
      }
    }
    if (!response.ok) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure("HubSpot company batch read failed", response.status, errorBody));
    }
    const body = (await response.json()) as { results?: HubSpotObjectRow[] };
    for (const row of body.results ?? []) {
      if (!row.id) continue;
      const account = accountFromCompany(row, owners, new Set(properties));
      if (account) accounts.push(account);
    }
  }
  return accounts;
}

async function searchUntil(
  token: string,
  object: string,
  filters: { propertyName: string; operator: string; value: string }[],
  startProperties: string[],
  optional: readonly string[],
  startId: string,
  deadlineMs: number,
) {
  const rows: HubSpotObjectRow[] = [];
  let lastId = startId || "0";
  let properties = startProperties;
  let drops = 0;
  for (let page = 0; page < ORDER_SEARCH_PAGE_CAP; page += 1) {
    if (Date.now() >= deadlineMs) return { rows, lastId, exhausted: false, properties };
    if (page > 0) await sleep(ORDER_SEARCH_DELAY_MS);
    const response = await hubspotFetchWithRetry(hubspotObjectsUrl(object, "/search"), {
      method: "POST",
      headers: { ...hubspotAuthHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        filterGroups: [{ filters: [...filters, { propertyName: "hs_object_id", operator: "GT", value: lastId }] }],
        sorts: [{ propertyName: "hs_object_id", direction: "ASCENDING" }],
        properties,
        limit: ORDER_SEARCH_PAGE_LIMIT,
      }),
    });
    if (response.status === 401 || response.status === 403) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure(`HubSpot refused the ${object} search`, response.status, errorBody));
    }
    if (response.status === 400 && drops < optional.length + 2) {
      const errorBody = await readHubSpotError(response);
      const next = propertiesAfterSearch400(properties, errorBody, optional);
      if (next) {
        properties = next;
        drops += 1;
        page -= 1;
        continue;
      }
      throw new Error(formatHubSpotFailure(`HubSpot ${object} search failed`, response.status, errorBody));
    }
    if (!response.ok) {
      const errorBody = await readHubSpotError(response);
      throw new Error(formatHubSpotFailure(`HubSpot ${object} search failed`, response.status, errorBody));
    }
    const body = (await response.json()) as HubSpotPage;
    const pageRows = body.results ?? [];
    if (pageRows.length === 0) return { rows, lastId, exhausted: true, properties };
    rows.push(...pageRows);
    const nextId = pageRows[pageRows.length - 1]?.id;
    if (!nextId || nextId === lastId) return { rows, lastId, exhausted: true, properties };
    lastId = nextId;
    if (rows.length >= 2000) return { rows, lastId, exhausted: false, properties };
    if (pageRows.length < ORDER_SEARCH_PAGE_LIMIT) return { rows, lastId, exhausted: true, properties };
  }
  return { rows, lastId, exhausted: false, properties };
}
