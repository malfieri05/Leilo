/**
 * Tables for Find New Leads (Lead Gen page), added to `schemaStatements`.
 * `lead_places`, `lead_counties` and `lead_sources` are filled by scripts/leads/refresh.mts, `lead_licenses` by that
 * script or an admin's "Refresh license files". Nothing here comes from or goes to HubSpot.
 */
export const leadFinderSchemaStatements = [
  // One row per usable US store listing. Area facts are the listing's block group (tract where that has no figure);
  // shares are per 1,000 people, distances hundredths of a mile (NULL when none is near).
  `CREATE TABLE IF NOT EXISTS lead_places (
    id uuid PRIMARY KEY,
    kinds integer NOT NULL,
    state char(2) NOT NULL,
    county char(5),
    name text NOT NULL,
    address text,
    city text,
    zip text,
    phone text,
    website text,
    chain boolean NOT NULL DEFAULT false,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    cell integer NOT NULL,
    income integer,
    density integer,
    jobs integer,
    married smallint,
    single smallint,
    age_21 smallint,
    age_35 smallint,
    age_45 smallint,
    age_65 smallint,
    near_gym smallint,
    near_grocery smallint,
    near_yoga smallint,
    near_kava smallint,
    near_smoke smallint
  )`,
  `CREATE INDEX IF NOT EXISTS lead_places_state_idx ON lead_places (state, county)`,
  `CREATE INDEX IF NOT EXISTS lead_places_cell_idx ON lead_places (cell)`,
  // religion: percent of the county's people by group, 2020. Shown as context only.
  `CREATE TABLE IF NOT EXISTS lead_counties (
    fips char(5) PRIMARY KEY,
    state char(2) NOT NULL,
    name text NOT NULL,
    religion jsonb
  )`,
  `CREATE TABLE IF NOT EXISTS lead_licenses (
    state char(2) NOT NULL,
    number text NOT NULL,
    address_key text NOT NULL,
    name text,
    type text NOT NULL,
    expires date,
    PRIMARY KEY (state, number, address_key)
  )`,
  // One row per source: when it was loaded, by whom, and the date of the data itself.
  `CREATE TABLE IF NOT EXISTS lead_sources (
    key text PRIMARY KEY,
    data_date text NOT NULL,
    row_count integer NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now(),
    loaded_by text NOT NULL
  )`,
  // A finished report, kept as it was. result is gzipped JSON in base64 (src/lib/packed-json.ts).
  `CREATE TABLE IF NOT EXISTS lead_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    ran_at timestamptz NOT NULL DEFAULT now(),
    ran_by text NOT NULL,
    filters jsonb NOT NULL,
    lead_count integer NOT NULL,
    result text NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS lead_reports_ran_idx ON lead_reports (organization_id, ran_at DESC)`,
];
