import { goalSchemaStatements, goalSeedStatements } from "@/lib/goals/schema";
import { lineKeySql } from "@/lib/directory/sku-pods";
import { leadFinderSchemaStatements } from "@/lib/lead-finder/schema";

import {
  accountStateCodeBackfillSql,
  arkStateCodeFunctionSql,
  orderShipStateCodeBackfillSql,
} from "@/lib/sources/landed-state";

export const schemaStatements = [
  arkStateCodeFunctionSql(),
  `CREATE TABLE IF NOT EXISTS organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS source_connections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    partner text NOT NULL DEFAULT '',
    method text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, source, partner)
  )`,
  `CREATE TABLE IF NOT EXISTS sync_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id uuid NOT NULL REFERENCES source_connections (id),
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    status text NOT NULL,
    row_count integer NOT NULL DEFAULT 0,
    message text
  )`,
  `CREATE INDEX IF NOT EXISTS sync_runs_connection_idx
    ON sync_runs (connection_id, started_at DESC)`,
  `ALTER TABLE sync_runs ADD COLUMN IF NOT EXISTS drive_file text`,
  `CREATE TABLE IF NOT EXISTS raw_payloads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    partner text NOT NULL DEFAULT '',
    kind text NOT NULL,
    external_id text,
    payload jsonb NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS raw_payloads_lookup_idx
    ON raw_payloads (organization_id, source, kind, external_id, received_at DESC)`,
  `CREATE INDEX IF NOT EXISTS raw_payloads_sync_kind_idx
    ON raw_payloads (sync_run_id, kind, received_at DESC)`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    external_id text NOT NULL,
    name text NOT NULL,
    address text,
    region text,
    industry_type text,
    customer_type text,
    ordering_method text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, source, external_id)
  )`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS distributor_territory text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS dsd_partner text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS owner_name text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS parent_external_id text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS parent_account_id uuid`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS postal_code text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS lat double precision`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS lng double precision`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS geocode_query text`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS chain_name text`,
  // HubSpot "Self-Distribution" is Yes (src/lib/sources/self-distribution.ts).
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS self_distribution boolean NOT NULL DEFAULT false`,
  `ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_parent_account_fk`,
  `ALTER TABLE accounts ADD CONSTRAINT accounts_parent_account_fk FOREIGN KEY (parent_account_id) REFERENCES accounts (id) ON DELETE SET NULL`,
  `CREATE INDEX IF NOT EXISTS accounts_parent_idx ON accounts (organization_id, parent_account_id)`,
  `CREATE OR REPLACE FUNCTION account_root_id(start_id uuid)
   RETURNS uuid
   LANGUAGE sql
   STABLE
   AS $$
     WITH RECURSIVE chain AS (
       SELECT id, parent_account_id, 0 AS n, ARRAY[id] AS path
       FROM accounts
       WHERE id = start_id
       UNION ALL
       SELECT parent.id, parent.parent_account_id, chain.n + 1, chain.path || parent.id
       FROM accounts AS parent
       JOIN chain ON parent.id = chain.parent_account_id
       WHERE chain.parent_account_id IS NOT NULL
         AND chain.n < 8
         AND NOT parent.id = ANY (chain.path)
     )
     SELECT id FROM chain ORDER BY n DESC LIMIT 1
   $$`,
  `CREATE INDEX IF NOT EXISTS accounts_org_source_idx
    ON accounts (organization_id, source)`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS state_code text`,
  `CREATE INDEX IF NOT EXISTS accounts_org_state_code_idx
    ON accounts (organization_id, state_code)`,
  accountStateCodeBackfillSql,
  `CREATE TABLE IF NOT EXISTS orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    external_id text NOT NULL,
    account_id uuid REFERENCES accounts (id),
    ordering_method text NOT NULL,
    direction text NOT NULL,
    ship_date date,
    revenue numeric(14, 2),
    currency text,
    tags text NOT NULL DEFAULT '',
    exclude_from_direct boolean NOT NULL DEFAULT false,
    partner text NOT NULL DEFAULT '',
    reference text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, source, external_id)
  )`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_company text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_region text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS product_ordered numeric(14, 2)`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS product_shipped numeric(14, 2)`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS report_week date`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS pipeline_id text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS pipeline_stage text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_cost numeric(14, 2)`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS fulfilled_date date`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS fulfillment_read boolean NOT NULL DEFAULT false`,
  `CREATE INDEX IF NOT EXISTS orders_method_idx
    ON orders (organization_id, ordering_method, direction)`,
  `CREATE INDEX IF NOT EXISTS orders_org_ship_date_idx
    ON orders (organization_id, ship_date DESC)
    WHERE ship_date IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS orders_org_account_idx
    ON orders (organization_id, account_id)`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_state_code text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_city text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS dsd_label text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_store text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS dsd_partner_key text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS dsd_partner_company_id text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS dsd_read boolean NOT NULL DEFAULT false`,
  // HubSpot record id and order name, so order drawers can link to HubSpot without raw_payloads.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS hubspot_object_id text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS hubspot_order_name text`,
  `CREATE INDEX IF NOT EXISTS orders_hubspot_order_name_idx
    ON orders (organization_id, hubspot_order_name)
    WHERE hubspot_order_name IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS orders_org_ship_state_code_idx
    ON orders (organization_id, ship_state_code)`,
  orderShipStateCodeBackfillSql,
  `CREATE TABLE IF NOT EXISTS order_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    sku text,
    product_type text,
    quantity numeric(14, 3),
    revenue numeric(14, 2)
  )`,
  `CREATE INDEX IF NOT EXISTS order_lines_order_id_idx ON order_lines (order_id)`,
  `ALTER TABLE order_lines ADD COLUMN IF NOT EXISTS cases_ordered numeric(14, 3)`,
  `ALTER TABLE order_lines ADD COLUMN IF NOT EXISTS cases_shipped numeric(14, 3)`,
  // The HubSpot line item name and pipeline as read, before the Master SKU mapping. A variety pack split into flavor
  // lines keeps its own name on each line. The directory maps these through the SKU crosswalk sheet.
  `ALTER TABLE order_lines ADD COLUMN IF NOT EXISTS line_name text`,
  `ALTER TABLE order_lines ADD COLUMN IF NOT EXISTS line_pipeline text`,
  // The crosswalk key of line_name, saved by Postgres on every insert and update, so the many queries that match lines
  // to the crosswalk read it instead of cleaning every name each time. Same expression as lineKeySql (sku-pods.ts).
  `ALTER TABLE order_lines ADD COLUMN IF NOT EXISTS line_name_key text GENERATED ALWAYS AS (${lineKeySql("line_name")}) STORED`,
  `CREATE TABLE IF NOT EXISTS sku_crosswalk_skus (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    master_sku text NOT NULL,
    product_type text NOT NULL DEFAULT '',
    flavor text NOT NULL DEFAULT '',
    format text NOT NULL DEFAULT '',
    position integer NOT NULL DEFAULT 0,
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, master_sku)
  )`,
  // What each Master SKU counts as (the sheet's POD flavors, POD type and Status; src/lib/directory/sku-pods.ts), set at sync.
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS pod_flavors text[] NOT NULL DEFAULT '{}'`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS format_label text`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS other_type text`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS upsell boolean NOT NULL DEFAULT false`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS pod_type text`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT ''`,
  `ALTER TABLE sku_crosswalk_skus ADD COLUMN IF NOT EXISTS unreported_cans boolean NOT NULL DEFAULT false`,
  `CREATE TABLE IF NOT EXISTS sku_crosswalk_lines (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    pipeline text NOT NULL,
    name_key text NOT NULL,
    line_name text NOT NULL,
    master_sku text NOT NULL,
    line_type text NOT NULL DEFAULT '',
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, pipeline, name_key)
  )`,
  `CREATE TABLE IF NOT EXISTS kehe_inventory_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    dc_code text NOT NULL,
    dc_name text NOT NULL,
    row_kind text NOT NULL,
    upc text NOT NULL DEFAULT '',
    sku text,
    description text,
    qty_on_hand numeric(14, 3),
    qty_on_po numeric(14, 3),
    weeks_on_hand numeric(14, 3),
    weeks_on_po numeric(14, 3),
    qty_on_sales_order numeric(14, 3),
    vendor_case_pack numeric(14, 3),
    captured_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS kehe_inventory_org_captured_idx
    ON kehe_inventory_snapshots (organization_id, captured_at DESC)`,
  `CREATE INDEX IF NOT EXISTS kehe_inventory_dc_upc_idx
    ON kehe_inventory_snapshots (organization_id, dc_code, upc)`,
  `CREATE TABLE IF NOT EXISTS spins_rows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    report_kind text NOT NULL,
    period_weeks integer NOT NULL,
    brand text,
    item_label text,
    upc text,
    retailer text,
    geography text,
    dollars numeric(14, 2),
    units numeric(14, 3),
    rank integer,
    dollars_pct_chg numeric(14, 4),
    units_pct_chg numeric(14, 4),
    included boolean NOT NULL,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE INDEX IF NOT EXISTS spins_rows_slot_idx
    ON spins_rows (organization_id, report_kind, period_weeks, included)`,
  `CREATE INDEX IF NOT EXISTS spins_rows_sync_idx
    ON spins_rows (organization_id, sync_run_id)`,
  `CREATE TABLE IF NOT EXISTS sku_catalog (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    catalog_key text NOT NULL,
    effective_date date,
    category text NOT NULL,
    item_number text,
    kehe_esn text,
    unit_upc text,
    case_upc text,
    gtin text,
    ranking integer,
    description text,
    inner_pack text,
    master_pack integer,
    unit_size text,
    fob_unit numeric(14, 2),
    fob_inner numeric(14, 2),
    fob_case numeric(14, 2),
    delivered_unit numeric(14, 2),
    delivered_inner numeric(14, 2),
    delivered_case numeric(14, 2),
    dsd_unit numeric(14, 2),
    dsd_inner numeric(14, 2),
    dsd_case numeric(14, 2),
    msrp numeric(14, 2),
    logistics jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_four_pack boolean NOT NULL DEFAULT false,
    format text NOT NULL,
    supplement_facts_url text,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (organization_id, catalog_key)
  )`,
  `CREATE INDEX IF NOT EXISTS sku_catalog_org_idx
    ON sku_catalog (organization_id, category, ranking)`,
  `CREATE TABLE IF NOT EXISTS promo_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    event_key text NOT NULL,
    account text NOT NULL,
    account_type text,
    distributor text,
    channel text NOT NULL,
    year integer NOT NULL,
    month integer NOT NULL,
    month_label text NOT NULL,
    summary text NOT NULL,
    status text NOT NULL DEFAULT 'active',
    start_date date,
    end_date date,
    row_order integer NOT NULL,
    notes text,
    UNIQUE (organization_id, event_key)
  )`,
  `CREATE INDEX IF NOT EXISTS promo_events_slot_idx
    ON promo_events (organization_id, year, month, channel)`,
  `CREATE TABLE IF NOT EXISTS promo_calendar_snapshots (
    organization_id uuid PRIMARY KEY REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    title text,
    source_note text,
    matrix jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS store_locator_doors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    sync_run_id uuid NOT NULL REFERENCES sync_runs (id),
    door_key text NOT NULL,
    name text NOT NULL,
    address text,
    city text,
    region text,
    channel text,
    website text,
    phone text,
    hours text,
    lat numeric(10, 6),
    lng numeric(10, 6),
    last_updated text,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (organization_id, door_key)
  )`,
  `CREATE INDEX IF NOT EXISTS store_locator_doors_org_idx
    ON store_locator_doors (organization_id, region, channel)`,
  `ALTER TABLE store_locator_doors ADD COLUMN IF NOT EXISTS website text`,
  `ALTER TABLE store_locator_doors ADD COLUMN IF NOT EXISTS phone text`,
  `ALTER TABLE store_locator_doors ADD COLUMN IF NOT EXISTS hours text`,
  `CREATE TABLE IF NOT EXISTS hubspot_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    external_id text NOT NULL,
    company_external_id text NOT NULL,
    full_name text NOT NULL,
    email text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS hubspot_contacts_company_idx
    ON hubspot_contacts (organization_id, company_external_id)`,
  // Read-only copies of HubSpot activity for the last 12 months. Notes, calls, emails, meetings and tasks.
  `CREATE TABLE IF NOT EXISTS hubspot_activities (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    activity_type text NOT NULL,
    external_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    owner_id text,
    owner_name text,
    title text,
    body_preview text,
    status text,
    direction text,
    due_at timestamptz,
    created_by_app boolean NOT NULL DEFAULT false,
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, activity_type, external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS hubspot_activities_time_idx
    ON hubspot_activities (organization_id, occurred_at DESC)`,
  `CREATE TABLE IF NOT EXISTS hubspot_activity_companies (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    activity_type text NOT NULL,
    external_id text NOT NULL,
    company_external_id text NOT NULL,
    PRIMARY KEY (organization_id, activity_type, external_id, company_external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS hubspot_activity_companies_company_idx
    ON hubspot_activity_companies (organization_id, company_external_id)`,
  `CREATE TABLE IF NOT EXISTS hubspot_company_contacts (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    company_external_id text NOT NULL,
    contact_external_id text NOT NULL,
    position integer NOT NULL,
    full_name text NOT NULL,
    email text,
    phone text,
    job_title text,
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, company_external_id, contact_external_id)
  )`,
  `CREATE TABLE IF NOT EXISTS activity_sync_state (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    key text NOT NULL,
    value text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, key)
  )`,
  // AI summaries live only in our database. They are never written to HubSpot.
  `CREATE TABLE IF NOT EXISTS activity_summaries (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    subject_type text NOT NULL,
    subject_id text NOT NULL,
    summary text NOT NULL,
    input_hash text NOT NULL,
    model text NOT NULL,
    generated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, subject_type, subject_id)
  )`,
  `CREATE TABLE IF NOT EXISTS hubspot_ticket_pipelines (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    pipeline_id text NOT NULL,
    label text NOT NULL,
    pipeline_kind text NOT NULL,
    stages jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, pipeline_id)
  )`,
  `CREATE TABLE IF NOT EXISTS hubspot_tickets (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    external_id text NOT NULL,
    pipeline_id text NOT NULL,
    pipeline_kind text NOT NULL,
    stage_id text NOT NULL,
    stage_label text NOT NULL,
    stage_display_order integer NOT NULL DEFAULT 0,
    subject text NOT NULL,
    description text,
    priority text,
    owner_id text,
    owner_name text,
    created_at timestamptz,
    closed_at timestamptz,
    is_closed boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS hubspot_tickets_board_idx
    ON hubspot_tickets (organization_id, pipeline_kind, stage_display_order, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS hubspot_tickets_kind_idx
    ON hubspot_tickets (organization_id, pipeline_kind)`,
  `CREATE TABLE IF NOT EXISTS lead_scrape_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    competitor text NOT NULL,
    states text[] NOT NULL DEFAULT '{}',
    industry_keywords text[] NOT NULL DEFAULT '{}',
    status text NOT NULL DEFAULT 'pending',
    row_count integer NOT NULL DEFAULT 0,
    started_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE store_locator_doors ADD COLUMN IF NOT EXISTS industry_type text`,
  `CREATE TABLE IF NOT EXISTS lead_competitors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS ark_brain_snapshots (
    organization_id uuid PRIMARY KEY REFERENCES organizations (id),
    document_id text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    source_url text NOT NULL,
    drive_modified_at timestamptz,
    sync_run_id uuid REFERENCES sync_runs (id),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS heyreach_webhook_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    event_id text NOT NULL,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id)
  )`,
  `CREATE INDEX IF NOT EXISTS heyreach_webhook_events_received_idx
    ON heyreach_webhook_events (organization_id, received_at DESC)`,
  `CREATE TABLE IF NOT EXISTS symbo_webhook_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    event_id text NOT NULL,
    event_type text NOT NULL,
    symbo_user_id text,
    payload jsonb NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id)
  )`,
  `CREATE INDEX IF NOT EXISTS symbo_webhook_events_received_idx
    ON symbo_webhook_events (organization_id, received_at DESC)`,
  `CREATE TABLE IF NOT EXISTS shipments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    external_id text NOT NULL,
    order_external_id text,
    status text,
    delivered_at timestamptz,
    carrier text,
    tracking_number text,
    tracking_url text,
    destination text,
    relevant_until date,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, source, external_id)
  )`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS tracking_url text`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination text`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ship_date date`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS land_date date`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS bol text`,
  `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pro_number text`,
  `CREATE INDEX IF NOT EXISTS shipments_org_source_idx
    ON shipments (organization_id, source)`,
  `CREATE TABLE IF NOT EXISTS account_commerce (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    last_ship date,
    is_prospect boolean NOT NULL DEFAULT false,
    revenue_90 numeric(14, 2) NOT NULL DEFAULT 0,
    revenue_365 numeric(14, 2) NOT NULL DEFAULT 0,
    rebuilt_at timestamptz NOT NULL DEFAULT now(),
    top_skus jsonb NOT NULL DEFAULT '[]'::jsonb,
    PRIMARY KEY (organization_id, account_id)
  )`,
  `ALTER TABLE account_commerce ADD COLUMN IF NOT EXISTS top_skus jsonb NOT NULL DEFAULT '[]'::jsonb`,
  `CREATE TABLE IF NOT EXISTS hubspot_industry_lookup (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    name_key text NOT NULL,
    hubspot_external_id text,
    industry_type text,
    customer_type text,
    ordering_method text,
    PRIMARY KEY (organization_id, name_key)
  )`,
  `CREATE TABLE IF NOT EXISTS hubspot_company_lookup (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    lookup_key text NOT NULL,
    hubspot_external_id text,
    industry_type text,
    customer_type text,
    ordering_method text,
    PRIMARY KEY (organization_id, lookup_key)
  )`,
  // US Census batch geocoder results. Kept in our database only; nothing here is written to HubSpot.
  `CREATE TABLE IF NOT EXISTS location_geocodes (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    address_hash text NOT NULL,
    input_address text,
    status text NOT NULL,
    quality text NOT NULL,
    matched_address text,
    lat double precision,
    lng double precision,
    geocoded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, account_id)
  )`,
  `CREATE INDEX IF NOT EXISTS location_geocodes_status_idx ON location_geocodes (organization_id, status, quality)`,
  // Metro circle centers for the DSD map and distributor pages, looked up after syncs (src/lib/dsd/place-geocodes.ts).
  // lat/lng NULL with checked_at set: nothing found; checked_at NULL: a page needs it and the next refresh looks it up.
  `CREATE TABLE IF NOT EXISTS place_geocodes (
    query text PRIMARY KEY,
    lat double precision,
    lng double precision,
    checked_at timestamptz
  )`,
  `CREATE TABLE IF NOT EXISTS account_channel_rollups (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    ordering_method text NOT NULL,
    direction text NOT NULL,
    last_ship date,
    revenue_90 numeric(14, 2) NOT NULL DEFAULT 0,
    revenue_365 numeric(14, 2) NOT NULL DEFAULT 0,
    rebuilt_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, account_id, ordering_method, direction)
  )`,
  `CREATE TABLE IF NOT EXISTS hubspot_sync_state (
    organization_id uuid PRIMARY KEY REFERENCES organizations (id),
    mode text NOT NULL DEFAULT 'backfill',
    stream text NOT NULL DEFAULT 'companies',
    last_object_id text NOT NULL DEFAULT '0',
    watermark timestamptz,
    note text,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  // One saved place per lane (orders, records, contacts). hubspot_sync_state above is the old single cursor; it only
  // seeds these rows the first time.
  `CREATE TABLE IF NOT EXISTS hubspot_sync_lanes (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    lane text NOT NULL,
    mode text NOT NULL,
    stream text NOT NULL,
    last_object_id text NOT NULL DEFAULT '0',
    watermark timestamptz,
    started_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, lane)
  )`,
  // Who may sign in. Google creates a Neon Auth user for anyone, so the app checks this list.
  `CREATE TABLE IF NOT EXISTS access_emails (
    email text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  // my_accounts_admin: admins, who manage the Users page and can open every rep's book on My Accounts.
  // hubspot_owner_id: whose book opens when the sign-in email is not the HubSpot one.
  `ALTER TABLE access_emails ADD COLUMN IF NOT EXISTS my_accounts_admin boolean NOT NULL DEFAULT false`,
  `ALTER TABLE access_emails ADD COLUMN IF NOT EXISTS hubspot_owner_id text`,
  // Who changed the invite list, and when. Kept after the person is removed.
  `CREATE TABLE IF NOT EXISTS access_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    actor text NOT NULL,
    action text NOT NULL,
    target text NOT NULL,
    detail text
  )`,
  // HubSpot owners and call outcomes, copied by the sync crons so pages never call HubSpot while loading.
  `CREATE TABLE IF NOT EXISTS hubspot_reference (
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kind text NOT NULL,
    external_id text NOT NULL,
    name text NOT NULL,
    email text,
    position int NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, kind, external_id)
  )`,
  // Which version of the shared page results pages read, and the one a refresh is loading. See data-generation.ts.
  `CREATE TABLE IF NOT EXISTS data_generation (
    id int PRIMARY KEY CHECK (id = 1),
    published bigint NOT NULL DEFAULT 1,
    published_at timestamptz NOT NULL DEFAULT now(),
    building bigint,
    building_since timestamptz
  )`,
  `INSERT INTO data_generation (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
  // Which refresh (deploy, day, version) has run, so a refresh cut off at the time limit is taken over by the next.
  `ALTER TABLE data_generation ADD COLUMN IF NOT EXISTS warm_key text`,
  `ALTER TABLE data_generation ADD COLUMN IF NOT EXISTS warm_started_at timestamptz`,
  `ALTER TABLE data_generation ADD COLUMN IF NOT EXISTS warm_done boolean NOT NULL DEFAULT false`,
  // Saved views (bookmarks). Personal rows belong to one sign-in email; team rows (owner_email NULL) show for everyone
  // and only admins change them. views: open drawer or map state saved with the link (see view-restore.ts).
  `CREATE TABLE IF NOT EXISTS user_bookmarks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_email text,
    team boolean NOT NULL DEFAULT false,
    name text NOT NULL,
    href text NOT NULL,
    views jsonb NOT NULL DEFAULT '{}'::jsonb,
    position int NOT NULL DEFAULT 0,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (team OR owner_email IS NOT NULL),
    CHECK (NOT team OR owner_email IS NULL)
  )`,
  `CREATE INDEX IF NOT EXISTS user_bookmarks_owner_idx ON user_bookmarks (owner_email, position) WHERE NOT team`,
  `CREATE INDEX IF NOT EXISTS user_bookmarks_team_idx ON user_bookmarks (position) WHERE team`,
  // Product Fit (Admin > Product Fit): which never-ordered product types POD Gaps flags, per Industry Type. A rule row
  // exists only for a cell an admin set; the others use the starting rules in src/config/product-fit.ts. industry ''
  // is a blank Industry Type. See src/lib/product-fit/.
  `CREATE TABLE IF NOT EXISTS product_fit_rules (
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    industry text NOT NULL,
    product_type text NOT NULL CHECK (product_type IN ('can', 'powder', 'extract', 'flakes')),
    rule text NOT NULL CHECK (rule IN ('always', 'auto', 'never')),
    updated_by text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, industry, product_type)
  )`,
  // The two settings, a version bumped by every change, and the rules and settings POD Gaps uses now (applied, set by
  // "Recalculate now" and after each sync; NULL means the starting rules).
  `CREATE TABLE IF NOT EXISTS product_fit_settings (
    organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    min_adoption numeric NOT NULL DEFAULT 0.15 CHECK (min_adoption >= 0 AND min_adoption <= 1),
    min_active int NOT NULL DEFAULT 10 CHECK (min_active >= 1),
    version bigint NOT NULL DEFAULT 0,
    applied jsonb,
    applied_version bigint NOT NULL DEFAULT 0,
    applied_at timestamptz,
    applied_by text,
    updated_by text,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Who changed which cell or setting, from what to what, and when; resets and recalculations too.
  `CREATE TABLE IF NOT EXISTS product_fit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    actor text NOT NULL,
    action text NOT NULL CHECK (action IN ('rule', 'setting', 'reset', 'apply')),
    industry text,
    product_type text,
    setting text,
    from_value text,
    to_value text
  )`,
  `CREATE INDEX IF NOT EXISTS product_fit_log_at_idx ON product_fit_log (organization_id, at DESC)`,
  // "Remove from my list" on My Accounts: one row per person and location or account. company_id is accounts.id. A paid
  // order dated after hidden_on, or added to ARK after hidden_at, ends the hide without touching the row. See
  // src/lib/reps/hidden.ts.
  `CREATE TABLE IF NOT EXISTS my_accounts_hidden (
    owner_email text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('location', 'account')),
    company_id uuid NOT NULL,
    reason text,
    hidden_on date NOT NULL,
    hidden_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_email, kind, company_id)
  )`,
  // When each order was first saved in ARK. The sync writes a row only when it inserts a new order
  // (src/lib/sources/persist.ts). Orders saved before this table existed have no row and count as added long ago. A hide
  // on My Accounts ends when a paid order under it arrives after hidden_at, even one dated earlier (late KEHE / DSD reports).
  `CREATE TABLE IF NOT EXISTS order_arrivals (
    order_id uuid PRIMARY KEY,
    added_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Dated KEHE Stock Status reports, one row per report × DC × UPC (row_kind 'sku') plus each DC's subtotal row
  // (row_kind 'subtotal', upc ''). Rows are only ever added: a report is identified by KEHE's own timestamp, so a file
  // seen twice is saved once. See src/lib/sources/kehe/stock-history.ts.
  `CREATE TABLE IF NOT EXISTS kehe_stock_history (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    kehe_timestamp timestamp NOT NULL,
    report_date date NOT NULL,
    dc_code text NOT NULL,
    dc_name text NOT NULL,
    row_kind text NOT NULL CHECK (row_kind IN ('sku', 'subtotal')),
    upc text NOT NULL DEFAULT '',
    description text,
    vendor_case_pack numeric(14, 3),
    qty_on_hand numeric(14, 3),
    qty_on_po numeric(14, 3),
    weeks_on_hand numeric(14, 3),
    weeks_on_po numeric(14, 3),
    qty_on_sales_order numeric(14, 3),
    source_file_id text NOT NULL,
    source_file_name text,
    imported_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, kehe_timestamp, dc_code, upc)
  )`,
  `CREATE INDEX IF NOT EXISTS kehe_stock_history_file_idx ON kehe_stock_history (organization_id, source_file_id)`,
  // Stock Status files the daily job read and did not save: the same KeHE pull under another name ('duplicate') or a
  // file it could not read ('unreadable'). Keyed by the file's Drive modified time, so a file changed in Drive is read
  // again. Rows are only ever added.
  `CREATE TABLE IF NOT EXISTS kehe_stock_skipped_files (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    source_file_id text NOT NULL,
    modified_time text NOT NULL,
    file_name text,
    reason text NOT NULL CHECK (reason IN ('duplicate', 'unreadable')),
    detail text,
    seen_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, source_file_id, modified_time)
  )`,
  // KEHE POs (#B- orders to KEHE): what the orders table does not keep. Notes names the DC; Is Canceled is read with it.
  // Read from HubSpot (read only) after each sync for POs that are new or changed since they were last read.
  `CREATE TABLE IF NOT EXISTS kehe_po_details (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    hubspot_object_id text NOT NULL,
    note text,
    canceled boolean NOT NULL DEFAULT false,
    read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, hubspot_object_id)
  )`,
  // Each KEHE PO's stage and line quantities, a row each time they change (the first row when ARK first saw the PO),
  // so a cancelled or reduced line keeps the quantity KEHE had on order. Rows are only ever added.
  `CREATE TABLE IF NOT EXISTS kehe_po_changes (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    hubspot_object_id text NOT NULL,
    seen_at timestamptz NOT NULL DEFAULT now(),
    stage text,
    canceled boolean NOT NULL DEFAULT false,
    lines jsonb NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (organization_id, hubspot_object_id, seen_at)
  )`,
  // Old #FL- and Airgoods-numbered Direct orders that look like a sale ARK already has. The order itself is saved in
  // orders at $0 with no lines, so no total counts it; its real amount and lines are kept here. choice is null until a
  // person picks Keep (the order counts) or Exclude (it stays at $0). See src/lib/sources/old-order-duplicates.ts.
  `CREATE TABLE IF NOT EXISTS old_order_duplicates (
    organization_id uuid NOT NULL REFERENCES organizations (id),
    external_id text NOT NULL,
    match_external_id text NOT NULL,
    revenue numeric(14, 2) NOT NULL,
    lines jsonb NOT NULL DEFAULT '[]',
    choice text CHECK (choice IN ('keep', 'exclude')),
    chosen_by text,
    chosen_at timestamptz,
    flagged_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, external_id)
  )`,
  // The Goals page. See src/lib/goals/schema.ts.
  ...goalSchemaStatements,
  ...leadFinderSchemaStatements,
  `CREATE TABLE IF NOT EXISTS schema_stamps (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`,
  `INSERT INTO organizations (name)
   VALUES ('Leilo')
   ON CONFLICT (name) DO NOTHING`,
  // After the organization row, which the goals belong to.
  ...goalSeedStatements(),
];
