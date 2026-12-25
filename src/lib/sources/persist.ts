import type { Sql } from "@/lib/db";
import { accountStateCodeExpression, orderShipStateCodeExpression } from "@/lib/sources/landed-state";
import { resolveHubSpotAccountParents } from "@/lib/sources/account-hierarchy";
import { rebuildReadModels } from "@/lib/sources/rebuild-read-models";
import { geocodePendingLocations } from "@/lib/geocode/run";
import { chunk } from "@/lib/sources/fields";
import { holdOldDuplicates, settleOldOrderChoices } from "@/lib/sources/old-order-duplicates";
import type {
  AccountDraft,
  ArkBrainSnapshotDraft,
  HubSpotContactDraft,
  HubSpotTicketDraft,
  HubSpotTicketPipelineDraft,
  KeheInventoryDraft,
  OrderDraft,
  PullResult,
  RawDraft,
  ShipmentDraft,
  PromoEventDraft,
  PromoSnapshotDraft,
  SkuCatalogDraft,
  SpinsRowDraft,
  StoreLocatorDoorDraft,
} from "@/lib/sources/types";

type Stored = {
  accounts: AccountDraft[];
  orders: OrderDraft[];
  shipments: ShipmentDraft[];
  raw: RawDraft[];
  inventory?: KeheInventoryDraft[];
  spinsRows?: SpinsRowDraft[];
  skuCatalog?: SkuCatalogDraft[];
  promoEvents?: PromoEventDraft[];
  promoSnapshot?: PromoSnapshotDraft;
  storeLocatorDoors?: StoreLocatorDoorDraft[];
  hubspotContacts?: HubSpotContactDraft[];
  hubspotTickets?: HubSpotTicketDraft[];
  hubspotTicketPipelines?: HubSpotTicketPipelineDraft[];
  arkBrainSnapshot?: ArkBrainSnapshotDraft;
  skipRaw?: boolean;
  /** The caller saves in several parts and runs refreshDerivedTables once at the end. */
  deferDerived?: boolean;
};

export async function persistBundle(
  sql: Sql,
  input: {
    organizationId: string;
    source: string;
    partner: string;
    syncRunId: string;
    bundle: Stored;
  },
) {
  const accounts = dedupe(input.bundle.accounts, (account) => account.externalId);
  let orders = dedupe(input.bundle.orders, (order) => order.externalId);
  const shipments = dedupe(input.bundle.shipments, (shipment) => shipment.externalId);
  const accountIds = await upsertAccounts(sql, input.organizationId, input.source, accounts);
  if (
    input.source === "hubspot" &&
    accounts.some((account) => account.parentExternalId !== undefined || account.chainName !== undefined)
  ) {
    await resolveHubSpotAccountParents(sql, input.organizationId);
  }
  // Every HubSpot sync saves through here, so old orders that look like duplicates are held the same way in all of them.
  if (input.source === "hubspot") orders = await holdOldDuplicates(sql, input.organizationId, orders);
  const orderIds = await upsertOrders(
    sql,
    input.organizationId,
    input.source,
    orders,
    accountIds,
  );
  await replaceLines(sql, orders, orderIds);
  if (input.source === "hubspot") await settleOldOrderChoices(sql, input.organizationId, orders);
  await upsertShipments(sql, input.organizationId, input.source, shipments);
  await insertInventory(sql, input.organizationId, input.syncRunId, input.bundle.inventory ?? []);
  if ((input.bundle.inventory ?? []).length > 0) {
    await sql.query(
      `DELETE FROM kehe_inventory_snapshots
       WHERE organization_id = $1 AND sync_run_id <> $2`,
      [input.organizationId, input.syncRunId],
    );
  }
  await insertSpinsRows(sql, input.organizationId, input.syncRunId, input.bundle.spinsRows ?? []);
  if (input.bundle.skuCatalog) {
    await replaceSkuCatalog(sql, input.organizationId, input.syncRunId, input.bundle.skuCatalog);
  }
  if (input.bundle.promoEvents) {
    await replacePromoEvents(sql, input.organizationId, input.syncRunId, input.bundle.promoEvents);
  }
  if (input.bundle.promoSnapshot) {
    await replacePromoSnapshot(sql, input.organizationId, input.syncRunId, input.bundle.promoSnapshot);
  }
  if (input.bundle.storeLocatorDoors) {
    await replaceStoreLocatorDoors(sql, input.organizationId, input.syncRunId, input.bundle.storeLocatorDoors);
  }
  if (input.bundle.hubspotContacts) {
    await replaceHubspotContacts(sql, input.organizationId, input.bundle.hubspotContacts);
  }
  if (input.bundle.hubspotTicketPipelines?.length) {
    await upsertHubspotTicketPipelines(sql, input.organizationId, input.bundle.hubspotTicketPipelines);
  }
  if (input.bundle.hubspotTickets?.length) {
    await upsertHubspotTicketRows(sql, input.organizationId, input.bundle.hubspotTickets);
  }
  if (input.bundle.arkBrainSnapshot) {
    await replaceArkBrainSnapshot(sql, input.organizationId, input.syncRunId, input.bundle.arkBrainSnapshot);
  }
  if (!input.bundle.skipRaw) await insertRaw(sql, input, input.bundle.raw);
  const driveFile = driveFileName(input.bundle.raw);
  if (driveFile) {
    await sql.query(`UPDATE sync_runs SET drive_file = $2 WHERE id = $1`, [input.syncRunId, driveFile]);
  }
  if ((accounts.length > 0 || orders.length > 0) && !input.bundle.deferDerived) {
    await refreshDerivedTables(sql, input.organizationId);
  }
}

/** Summary tables and map pins, from the accounts and orders just saved. */
export async function refreshDerivedTables(sql: Sql, organizationId: string, geocodeMs = 45_000) {
  await rebuildReadModels(sql, organizationId);
  // New or changed street addresses only. Small per-sync budget; a failure here never fails the sync.
  try {
    await geocodePendingLocations(sql, organizationId, { maxAddresses: 1000, deadlineMs: geocodeMs });
  } catch (error) {
    console.error("Census geocoding skipped:", error instanceof Error ? error.message : error);
  }
}

function driveFileName(raw: RawDraft[]) {
  for (const item of raw) {
    if (item.kind !== "category" || !item.payload || typeof item.payload !== "object") continue;
    const name = (item.payload as { driveFile?: unknown }).driveFile;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return null;
}

function dedupe<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T>();
  for (const item of items) map.set(key(item), item);
  return [...map.values()];
}

async function upsertAccounts(
  sql: Sql,
  organizationId: string,
  source: string,
  accounts: AccountDraft[],
) {
  const ids = new Map<string, string>();
  for (const group of chunk(accounts, 40)) {
    const params: unknown[] = [];
    const values = group.map((account, index) => {
      const base = index * 12;
      params.push(
        organizationId,
        source,
        account.externalId,
        account.name,
        account.address,
        account.region,
        account.industryType,
        account.customerType,
        account.orderingMethod,
        account.distributorTerritory ?? null,
        account.dsdPartner ?? null,
        account.ownerName ?? null,
      );
      const slot = (offset: number) => `$${base + offset}`;
      const stateCode = accountStateCodeExpression(slot(6), slot(5));
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)}, ${slot(10)}, ${slot(11)}, ${slot(12)}, ${stateCode})`;
    });
    const rows = (await sql.query(
      `INSERT INTO accounts (
        organization_id, source, external_id, name, address, region,
        industry_type, customer_type, ordering_method, distributor_territory, dsd_partner, owner_name, state_code
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, source, external_id)
      DO UPDATE SET
        name = EXCLUDED.name,
        address = EXCLUDED.address,
        region = EXCLUDED.region,
        industry_type = EXCLUDED.industry_type,
        customer_type = EXCLUDED.customer_type,
        ordering_method = EXCLUDED.ordering_method,
        distributor_territory = EXCLUDED.distributor_territory,
        dsd_partner = EXCLUDED.dsd_partner,
        owner_name = COALESCE(EXCLUDED.owner_name, accounts.owner_name),
        state_code = ${accountStateCodeExpression("EXCLUDED.region", "EXCLUDED.address")},
        updated_at = now()
      RETURNING id, external_id`,
      // shortcut: a pull that omits hubspot_owner_id keeps the stored name
      params,
    )) as { id: string; external_id: string }[];
    for (const row of rows) ids.set(row.external_id, row.id);
  }
  await writeAccountHierarchy(sql, organizationId, source, accounts);
  return ids;
}

/** Writes parent, ZIP, and chain name only when this pull actually read those HubSpot properties. */
async function writeAccountHierarchy(
  sql: Sql,
  organizationId: string,
  source: string,
  accounts: AccountDraft[],
) {
  const rows = accounts.filter(
    (account) =>
      account.parentExternalId !== undefined || account.postalCode !== undefined || account.chainName !== undefined,
  );
  for (const group of chunk(rows, 40)) {
    const params: unknown[] = [organizationId, source];
    const values = group.map((account) => {
      const base = params.length;
      params.push(
        account.externalId,
        account.parentExternalId === undefined ? null : account.parentExternalId,
        account.parentExternalId !== undefined,
        account.postalCode === undefined ? null : account.postalCode,
        account.postalCode !== undefined,
        account.chainName === undefined ? null : account.chainName,
        account.chainName !== undefined,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}::text, ${slot(2)}::text, ${slot(3)}::boolean, ${slot(4)}::text, ${slot(5)}::boolean, ${slot(6)}::text, ${slot(7)}::boolean)`;
    });
    await sql.query(
      `UPDATE accounts AS a
       SET
         parent_external_id = CASE WHEN v.parent_set THEN v.parent_external_id ELSE a.parent_external_id END,
         postal_code = CASE WHEN v.postal_set THEN v.postal_code ELSE a.postal_code END,
         chain_name = CASE WHEN v.chain_set THEN v.chain_name ELSE a.chain_name END
       FROM (VALUES ${values.join(", ")}) AS v(external_id, parent_external_id, parent_set, postal_code, postal_set, chain_name, chain_set)
       WHERE a.organization_id = $1
         AND a.source = $2
         AND a.external_id = v.external_id`,
      params,
    );
  }
}

async function upsertOrders(
  sql: Sql,
  organizationId: string,
  source: string,
  orders: OrderDraft[],
  accountIds: Map<string, string>,
) {
  const ids = new Map<string, string>();
  for (const group of chunk(orders, 80)) {
    const params: unknown[] = [];
    const values = group.map((order, index) => {
      const base = index * 26;
      params.push(
        organizationId,
        source,
        order.externalId,
        order.accountExternalId ? (accountIds.get(order.accountExternalId) ?? null) : null,
        order.orderingMethod,
        order.direction,
        order.shipDate,
        order.revenue,
        order.shippingCost ?? null,
        order.currency,
        order.tags,
        order.excludeFromDirect,
        order.partner,
        order.reference ?? null,
        order.shipCompany ?? null,
        order.shipRegion ?? null,
        order.shipCity ?? null,
        order.productOrdered ?? null,
        order.productShipped ?? null,
        order.reportWeek ?? null,
        order.pipelineId ?? null,
        order.pipelineStage ?? null,
        order.fulfilledDate ?? null,
        order.fulfillmentRead === true,
        order.hubspotObjectId ?? null,
        order.hubspotOrderName ?? null,
      );
      const slot = (offset: number) => `$${base + offset}`;
      const shipState = orderShipStateCodeExpression(slot(16));
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)}, ${slot(10)}, ${slot(11)}, ${slot(12)}, ${slot(13)}, ${slot(14)}, ${slot(15)}, ${slot(16)}, ${shipState}, ${slot(17)}, ${slot(18)}, ${slot(19)}, ${slot(20)}, ${slot(21)}, ${slot(22)}, ${slot(23)}, ${slot(24)}, ${slot(25)}, ${slot(26)})`;
    });
    const rows = (await sql.query(
      `INSERT INTO orders (
        organization_id, source, external_id, account_id, ordering_method, direction,
        ship_date, revenue, shipping_cost, currency, tags, exclude_from_direct, partner, reference, ship_company, ship_region, ship_state_code, ship_city,
        product_ordered, product_shipped, report_week, pipeline_id, pipeline_stage, fulfilled_date, fulfillment_read,
        hubspot_object_id, hubspot_order_name
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, source, external_id)
      DO UPDATE SET
        account_id = EXCLUDED.account_id,
        ordering_method = EXCLUDED.ordering_method,
        direction = EXCLUDED.direction,
        ship_date = EXCLUDED.ship_date,
        revenue = EXCLUDED.revenue,
        shipping_cost = COALESCE(EXCLUDED.shipping_cost, orders.shipping_cost),
        currency = EXCLUDED.currency,
        tags = EXCLUDED.tags,
        exclude_from_direct = EXCLUDED.exclude_from_direct,
        partner = EXCLUDED.partner,
        reference = EXCLUDED.reference,
        ship_company = COALESCE(EXCLUDED.ship_company, orders.ship_company),
        ship_region = COALESCE(EXCLUDED.ship_region, orders.ship_region),
        ship_state_code = ${orderShipStateCodeExpression("COALESCE(EXCLUDED.ship_region, orders.ship_region)")},
        ship_city = COALESCE(EXCLUDED.ship_city, orders.ship_city),
        product_ordered = COALESCE(EXCLUDED.product_ordered, orders.product_ordered),
        product_shipped = COALESCE(EXCLUDED.product_shipped, orders.product_shipped),
        report_week = COALESCE(EXCLUDED.report_week, orders.report_week),
        pipeline_id = COALESCE(EXCLUDED.pipeline_id, orders.pipeline_id),
        pipeline_stage = COALESCE(EXCLUDED.pipeline_stage, orders.pipeline_stage),
        fulfilled_date = EXCLUDED.fulfilled_date,
        fulfillment_read = orders.fulfillment_read OR EXCLUDED.fulfillment_read,
        hubspot_object_id = COALESCE(EXCLUDED.hubspot_object_id, orders.hubspot_object_id),
        hubspot_order_name = COALESCE(EXCLUDED.hubspot_order_name, orders.hubspot_order_name),
        updated_at = now()
      RETURNING id, external_id, (xmax = 0) AS inserted`,
      params,
    )) as { id: string; external_id: string; inserted: boolean }[];
    for (const row of rows) ids.set(row.external_id, row.id);
    // An order from 2022 or 2023 is not news: it must not bring back a location someone removed from their list.
    const old = new Set(group.filter((order) => order.oldDirect).map((order) => order.externalId));
    await stampArrivals(sql, rows.filter((row) => !old.has(row.external_id)));
  }
  await stampDsdPartners(sql, orders, ids);
  return ids;
}

/**
 * Notes when an order was first saved in ARK. `xmax = 0` in RETURNING marks a row the upsert inserted rather than
 * updated, so a re-synced order keeps its first time. My Accounts uses this to end a hide on a late-reported order.
 * A failure is logged and never fails the sync: the orders are already saved, and the date rule still ends hides.
 */
export async function stampArrivals(sql: Pick<Sql, "query">, rows: readonly { id: string; inserted: boolean }[]) {
  const orderIds = rows.filter((row) => row.inserted).map((row) => row.id);
  if (!orderIds.length) return;
  try {
    await sql.query(
      `INSERT INTO order_arrivals (order_id) SELECT unnest($1::uuid[]) ON CONFLICT (order_id) DO NOTHING`,
      [orderIds],
    );
  } catch (error) {
    console.error("Order arrival times could not be saved:", error instanceof Error ? error.message : error);
  }
}

/** Store the raw DSD label and store with the partner they resolve to. Unresolved orders keep null key and id. */
async function stampDsdPartners(sql: Sql, orders: OrderDraft[], ids: Map<string, string>) {
  const stamps = orders
    .filter((order) => order.dsdRead && ids.has(order.externalId))
    .map((order) => ({
      id: ids.get(order.externalId),
      label: order.dsdLabel ?? null,
      store: order.sourceStore ?? null,
      key: order.dsdPartnerKey ?? null,
      cid: order.dsdPartnerCompanyId ?? null,
    }));
  for (const group of chunk(stamps, 500)) {
    await sql.query(
      `UPDATE orders o
       SET dsd_label = v.label, source_store = v.store, dsd_partner_key = v.key,
           dsd_partner_company_id = v.cid, dsd_read = true
       FROM jsonb_to_recordset($1::jsonb) AS v(id uuid, label text, store text, key text, cid text)
       WHERE o.id = v.id`,
      [JSON.stringify(group)],
    );
  }
}

async function replaceLines(sql: Sql, orders: OrderDraft[], orderIds: Map<string, string>) {
  const ids = [...orderIds.values()];
  for (const group of chunk(ids, 100)) {
    const slots = group.map((_, index) => `$${index + 1}`).join(", ");
    await sql.query(`DELETE FROM order_lines WHERE order_id IN (${slots})`, group);
  }

  const lines = orders.flatMap((order) => {
    const orderId = orderIds.get(order.externalId);
    if (!orderId) return [];
    return order.lines
      .filter(
        (line) =>
          line.sku ||
          line.productType ||
          line.quantity !== null ||
          line.revenue !== null ||
          line.casesOrdered != null ||
          line.casesShipped != null,
      )
      .map((line) => ({ orderId, ...line }));
  });

  for (const group of chunk(lines, 80)) {
    const params: unknown[] = [];
    const values = group.map((line, index) => {
      const base = index * 9;
      params.push(
        line.orderId,
        line.sku,
        line.productType,
        line.quantity,
        line.revenue,
        line.casesOrdered ?? null,
        line.casesShipped ?? null,
        line.lineName ?? null,
        line.linePipeline ?? null,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)})`;
    });
    await sql.query(
      `INSERT INTO order_lines (
        order_id, sku, product_type, quantity, revenue, cases_ordered, cases_shipped, line_name, line_pipeline
      ) VALUES ${values.join(", ")}`,
      params,
    );
  }
}

async function upsertShipments(
  sql: Sql,
  organizationId: string,
  source: string,
  shipments: ShipmentDraft[],
) {
  for (const group of chunk(shipments, 40)) {
    const params: unknown[] = [];
    const values = group.map((shipment, index) => {
      const base = index * 15;
      params.push(
        organizationId,
        source,
        shipment.externalId,
        shipment.orderExternalId,
        shipment.status,
        shipment.deliveredAt,
        shipment.carrier,
        shipment.trackingNumber,
        shipment.trackingUrl ?? null,
        shipment.destination ?? null,
        shipment.relevantUntil,
        shipment.shipDate ?? null,
        shipment.landDate ?? null,
        shipment.bol ?? null,
        shipment.proNumber ?? null,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)}, ${slot(10)}, ${slot(11)}, ${slot(12)}, ${slot(13)}, ${slot(14)}, ${slot(15)})`;
    });
    await sql.query(
      `INSERT INTO shipments (
        organization_id, source, external_id, order_external_id, status,
        delivered_at, carrier, tracking_number, tracking_url, destination, relevant_until,
        ship_date, land_date, bol, pro_number
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, source, external_id)
      DO UPDATE SET
        order_external_id = EXCLUDED.order_external_id,
        status = EXCLUDED.status,
        delivered_at = EXCLUDED.delivered_at,
        carrier = EXCLUDED.carrier,
        tracking_number = EXCLUDED.tracking_number,
        tracking_url = EXCLUDED.tracking_url,
        destination = EXCLUDED.destination,
        relevant_until = EXCLUDED.relevant_until,
        ship_date = EXCLUDED.ship_date,
        land_date = EXCLUDED.land_date,
        bol = EXCLUDED.bol,
        pro_number = EXCLUDED.pro_number,
        updated_at = now()`,
      params,
    );
  }
}

async function insertInventory(
  sql: Sql,
  organizationId: string,
  syncRunId: string,
  rows: KeheInventoryDraft[],
) {
  for (const group of chunk(rows, 40)) {
    const params: unknown[] = [];
    const values = group.map((row, index) => {
      const base = index * 14;
      params.push(
        organizationId,
        syncRunId,
        row.dcCode,
        row.dcName,
        row.rowKind,
        row.upc,
        row.sku,
        row.description,
        row.qtyOnHand,
        row.qtyOnPo,
        row.weeksOnHand,
        row.weeksOnPo,
        row.qtyOnSalesOrder,
        row.vendorCasePack,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => slot(n)).join(", ")})`;
    });
    await sql.query(
      `INSERT INTO kehe_inventory_snapshots (
        organization_id, sync_run_id, dc_code, dc_name, row_kind, upc, sku, description,
        qty_on_hand, qty_on_po, weeks_on_hand, weeks_on_po, qty_on_sales_order, vendor_case_pack
      ) VALUES ${values.join(", ")}`,
      params,
    );
  }
}

async function insertSpinsRows(sql: Sql, organizationId: string, syncRunId: string, rows: SpinsRowDraft[]) {
  for (const group of chunk(rows, 20)) {
    const params: unknown[] = [];
    const values = group.map((row, index) => {
      const base = index * 16;
      params.push(
        organizationId,
        syncRunId,
        row.reportKind,
        row.periodWeeks,
        row.brand,
        row.itemLabel,
        row.upc,
        row.retailer,
        row.geography,
        row.dollars,
        row.units,
        row.rank,
        row.dollarsPct,
        row.unitsPct,
        row.included,
        JSON.stringify(row.payload),
      );
      const slot = (offset: number) => `$${base + offset}`;
      const cols = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => slot(n));
      return `(${cols.join(", ")}, ${slot(16)}::jsonb)`;
    });
    await sql.query(
      `INSERT INTO spins_rows (
        organization_id, sync_run_id, report_kind, period_weeks, brand, item_label, upc, retailer,
        geography, dollars, units, rank, dollars_pct_chg, units_pct_chg, included, payload
      ) VALUES ${values.join(", ")}`,
      params,
    );
  }
}

async function replaceSkuCatalog(sql: Sql, organizationId: string, syncRunId: string, rows: SkuCatalogDraft[]) {
  const kept = dedupe(rows, (row) => row.catalogKey);
  for (const group of chunk(kept, 15)) {
    const params: unknown[] = [];
    const values = group.map((row, index) => {
      const base = index * 29;
      params.push(
        organizationId,
        syncRunId,
        row.catalogKey,
        row.effectiveDate,
        row.category,
        row.itemNumber,
        row.keheEsn,
        row.unitUpc,
        row.caseUpc,
        row.gtin,
        row.ranking,
        row.description,
        row.innerPack,
        row.masterPack,
        row.unitSize,
        row.fobUnit,
        row.fobInner,
        row.fobCase,
        row.deliveredUnit,
        row.deliveredInner,
        row.deliveredCase,
        row.dsdUnit,
        row.dsdInner,
        row.dsdCase,
        row.msrp,
        JSON.stringify(row.logistics),
        row.isFourPack,
        row.format,
        JSON.stringify(row.payload),
      );
      const slot = (offset: number) => `$${base + offset}`;
      const cols = Array.from({ length: 25 }, (_, offset) => slot(offset + 1));
      return `(${cols.join(", ")}, ${slot(26)}::jsonb, ${slot(27)}, ${slot(28)}, ${slot(29)}::jsonb)`;
    });
    await sql.query(
      `INSERT INTO sku_catalog (
        organization_id, sync_run_id, catalog_key, effective_date, category, item_number, kehe_esn,
        unit_upc, case_upc, gtin, ranking, description, inner_pack, master_pack, unit_size,
        fob_unit, fob_inner, fob_case, delivered_unit, delivered_inner, delivered_case,
        dsd_unit, dsd_inner, dsd_case, msrp, logistics, is_four_pack, format, payload
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, catalog_key) DO UPDATE SET
        sync_run_id = EXCLUDED.sync_run_id,
        effective_date = EXCLUDED.effective_date,
        category = EXCLUDED.category,
        item_number = EXCLUDED.item_number,
        kehe_esn = EXCLUDED.kehe_esn,
        unit_upc = EXCLUDED.unit_upc,
        case_upc = EXCLUDED.case_upc,
        gtin = EXCLUDED.gtin,
        ranking = EXCLUDED.ranking,
        description = EXCLUDED.description,
        inner_pack = EXCLUDED.inner_pack,
        master_pack = EXCLUDED.master_pack,
        unit_size = EXCLUDED.unit_size,
        fob_unit = EXCLUDED.fob_unit,
        fob_inner = EXCLUDED.fob_inner,
        fob_case = EXCLUDED.fob_case,
        delivered_unit = EXCLUDED.delivered_unit,
        delivered_inner = EXCLUDED.delivered_inner,
        delivered_case = EXCLUDED.delivered_case,
        dsd_unit = EXCLUDED.dsd_unit,
        dsd_inner = EXCLUDED.dsd_inner,
        dsd_case = EXCLUDED.dsd_case,
        msrp = EXCLUDED.msrp,
        logistics = EXCLUDED.logistics,
        is_four_pack = EXCLUDED.is_four_pack,
        format = EXCLUDED.format,
        payload = EXCLUDED.payload`,
      params,
    );
  }
  const keys = kept.map((row) => row.catalogKey);
  await sql.query(
    `DELETE FROM sku_catalog WHERE organization_id = $1 AND NOT (catalog_key = ANY($2::text[]))`,
    [organizationId, keys],
  );
}

async function replacePromoEvents(sql: Sql, organizationId: string, syncRunId: string, rows: PromoEventDraft[]) {
  const kept = dedupe(rows, (row) => row.eventKey);
  for (const group of chunk(kept, 20)) {
    const params: unknown[] = [];
    const values = group.map((row, index) => {
      const base = index * 16;
      params.push(
        organizationId,
        syncRunId,
        row.eventKey,
        row.account,
        row.accountType,
        row.distributor,
        row.channel,
        row.year,
        row.month,
        row.monthLabel,
        row.summary,
        row.status,
        row.startDate,
        row.endDate,
        row.rowOrder,
        row.notes,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${Array.from({ length: 16 }, (_, offset) => slot(offset + 1)).join(", ")})`;
    });
    await sql.query(
      `INSERT INTO promo_events (
        organization_id, sync_run_id, event_key, account, account_type, distributor, channel,
        year, month, month_label, summary, status, start_date, end_date, row_order, notes
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, event_key) DO UPDATE SET
        sync_run_id = EXCLUDED.sync_run_id,
        account = EXCLUDED.account,
        account_type = EXCLUDED.account_type,
        distributor = EXCLUDED.distributor,
        channel = EXCLUDED.channel,
        year = EXCLUDED.year,
        month = EXCLUDED.month,
        month_label = EXCLUDED.month_label,
        summary = EXCLUDED.summary,
        status = EXCLUDED.status,
        start_date = EXCLUDED.start_date,
        end_date = EXCLUDED.end_date,
        row_order = EXCLUDED.row_order,
        notes = EXCLUDED.notes`,
      params,
    );
  }
  await sql.query(`DELETE FROM promo_events WHERE organization_id = $1 AND NOT (event_key = ANY($2::text[]))`, [
    organizationId,
    kept.map((row) => row.eventKey),
  ]);
}

async function replaceStoreLocatorDoors(
  sql: Sql,
  organizationId: string,
  syncRunId: string,
  doors: StoreLocatorDoorDraft[],
) {
  const kept = dedupe(doors, (door) => door.doorKey);
  for (const group of chunk(kept, 40)) {
    const params: unknown[] = [];
    const values = group.map((door, index) => {
      const base = index * 15;
      params.push(
        organizationId,
        syncRunId,
        door.doorKey,
        door.name,
        door.address,
        door.city,
        door.region,
        door.channel,
        door.website,
        door.phone,
        door.hours,
        door.lat,
        door.lng,
        door.lastUpdated,
        JSON.stringify(door.payload),
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)}, ${slot(10)}, ${slot(11)}, ${slot(12)}, ${slot(13)}, ${slot(14)}, ${slot(15)}::jsonb)`;
    });
    await sql.query(
      `INSERT INTO store_locator_doors (
        organization_id, sync_run_id, door_key, name, address, city, region,
        channel, website, phone, hours, lat, lng, last_updated, payload
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, door_key) DO UPDATE SET
        sync_run_id = EXCLUDED.sync_run_id,
        name = EXCLUDED.name,
        address = EXCLUDED.address,
        city = EXCLUDED.city,
        region = EXCLUDED.region,
        channel = EXCLUDED.channel,
        website = EXCLUDED.website,
        phone = EXCLUDED.phone,
        hours = EXCLUDED.hours,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        last_updated = EXCLUDED.last_updated,
        payload = EXCLUDED.payload`,
      params,
    );
  }
  await sql.query(`DELETE FROM store_locator_doors WHERE organization_id = $1 AND NOT (door_key = ANY($2::text[]))`, [
    organizationId,
    kept.map((door) => door.doorKey),
  ]);
}

async function replacePromoSnapshot(sql: Sql, organizationId: string, syncRunId: string, snapshot: PromoSnapshotDraft) {
  await sql.query(
    `INSERT INTO promo_calendar_snapshots (organization_id, sync_run_id, title, source_note, matrix)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (organization_id) DO UPDATE SET
       sync_run_id = EXCLUDED.sync_run_id,
       title = EXCLUDED.title,
       source_note = EXCLUDED.source_note,
       matrix = EXCLUDED.matrix`,
    [organizationId, syncRunId, snapshot.title, snapshot.sourceNote, JSON.stringify({ months: snapshot.months, rows: snapshot.rows })],
  );
}

async function replaceArkBrainSnapshot(
  sql: Sql,
  organizationId: string,
  syncRunId: string,
  snapshot: ArkBrainSnapshotDraft,
) {
  await sql.query(
    `INSERT INTO ark_brain_snapshots (
      organization_id, document_id, title, body, source_url, drive_modified_at, sync_run_id
    ) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7)
    ON CONFLICT (organization_id)
    DO UPDATE SET
      document_id = EXCLUDED.document_id,
      title = EXCLUDED.title,
      body = EXCLUDED.body,
      source_url = EXCLUDED.source_url,
      drive_modified_at = EXCLUDED.drive_modified_at,
      sync_run_id = EXCLUDED.sync_run_id,
      updated_at = now()`,
    [
      organizationId,
      snapshot.documentId,
      snapshot.title,
      snapshot.body,
      snapshot.sourceUrl,
      snapshot.driveModifiedAt,
      syncRunId,
    ],
  );
}

async function upsertHubspotTicketPipelines(
  sql: Sql,
  organizationId: string,
  pipelines: HubSpotTicketPipelineDraft[],
) {
  for (const group of chunk(pipelines, 20)) {
    const params: unknown[] = [];
    const values = group.map((pipeline, index) => {
      const base = index * 5;
      params.push(organizationId, pipeline.pipelineId, pipeline.label, pipeline.kind, JSON.stringify(pipeline.stages));
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}::jsonb)`;
    });
    await sql.query(
      `INSERT INTO hubspot_ticket_pipelines (
        organization_id, pipeline_id, label, pipeline_kind, stages
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, pipeline_id)
      DO UPDATE SET
        label = EXCLUDED.label,
        pipeline_kind = EXCLUDED.pipeline_kind,
        stages = EXCLUDED.stages,
        updated_at = now()`,
      params,
    );
  }
}

async function upsertHubspotTicketRows(sql: Sql, organizationId: string, tickets: HubSpotTicketDraft[]) {
  for (const group of chunk(tickets, 25)) {
    const params: unknown[] = [];
    const values = group.map((ticket, index) => {
      const base = index * 15;
      params.push(
        organizationId,
        ticket.externalId,
        ticket.pipelineId,
        ticket.pipelineKind,
        ticket.stageId,
        ticket.stageLabel,
        ticket.stageDisplayOrder,
        ticket.subject,
        ticket.description,
        ticket.priority,
        ticket.ownerId,
        ticket.ownerName,
        ticket.createdAt,
        ticket.closedAt,
        ticket.isClosed,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}, ${slot(8)}, ${slot(9)}, ${slot(10)}, ${slot(11)}, ${slot(12)}, ${slot(13)}, ${slot(14)}, ${slot(15)})`;
    });
    await sql.query(
      `INSERT INTO hubspot_tickets (
        organization_id, external_id, pipeline_id, pipeline_kind, stage_id, stage_label,
        stage_display_order, subject, description, priority, owner_id, owner_name,
        created_at, closed_at, is_closed
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, external_id)
      DO UPDATE SET
        pipeline_id = EXCLUDED.pipeline_id,
        pipeline_kind = EXCLUDED.pipeline_kind,
        stage_id = EXCLUDED.stage_id,
        stage_label = EXCLUDED.stage_label,
        stage_display_order = EXCLUDED.stage_display_order,
        subject = EXCLUDED.subject,
        description = EXCLUDED.description,
        priority = EXCLUDED.priority,
        owner_id = EXCLUDED.owner_id,
        owner_name = EXCLUDED.owner_name,
        created_at = EXCLUDED.created_at,
        closed_at = EXCLUDED.closed_at,
        is_closed = EXCLUDED.is_closed,
        updated_at = now()`,
      params,
    );
  }
}

async function replaceHubspotContacts(sql: Sql, organizationId: string, contacts: HubSpotContactDraft[]) {
  for (const group of chunk(contacts, 40)) {
    const params: unknown[] = [];
    const values = group.map((contact, index) => {
      const base = index * 5;
      params.push(
        organizationId,
        contact.externalId,
        contact.companyExternalId,
        contact.fullName,
        contact.email,
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)})`;
    });
    await sql.query(
      `INSERT INTO hubspot_contacts (
        organization_id, external_id, company_external_id, full_name, email
      ) VALUES ${values.join(", ")}
      ON CONFLICT (organization_id, external_id)
      DO UPDATE SET
        company_external_id = EXCLUDED.company_external_id,
        full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        updated_at = now()`,
      params,
    );
  }
}

async function insertRaw(
  sql: Sql,
  input: { organizationId: string; source: string; partner: string; syncRunId: string },
  raw: RawDraft[],
) {
  for (const group of chunk(raw, 80)) {
    const params: unknown[] = [];
    const values = group.map((item, index) => {
      const base = index * 7;
      params.push(
        input.syncRunId,
        input.organizationId,
        input.source,
        input.partner,
        item.kind,
        item.externalId,
        JSON.stringify(item.payload),
      );
      const slot = (offset: number) => `$${base + offset}`;
      return `(${slot(1)}, ${slot(2)}, ${slot(3)}, ${slot(4)}, ${slot(5)}, ${slot(6)}, ${slot(7)}::jsonb)`;
    });
    await sql.query(
      `INSERT INTO raw_payloads (
        sync_run_id, organization_id, source, partner, kind, external_id, payload
      ) VALUES ${values.join(", ")}`,
      params,
    );
  }
}

export function emptyPull(message: string, skipped = false): PullResult {
  return {
    message,
    rowCount: 0,
    skipped,
    accounts: [],
    orders: [],
    shipments: [],
    raw: [],
  };
}
