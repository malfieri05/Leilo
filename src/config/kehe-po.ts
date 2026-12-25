/**
 * KEHE purchase orders: the #B- orders in HubSpot whose customer is KEHE (ordering method KEHE, sold to). Edit here
 * when the order pipeline's stages or the PO rules change.
 */

/** Order pipeline stages, from HubSpot's hs_pipeline_stage options. */
export const KEHE_PO_STAGES: Record<string, string> = {
  "4b27b500-f031-4927-9811-68a0b525cbae": "Open",
  "937ea84d-0a4f-4dcf-9028-3f9c2aafbf03": "Processed",
  "aa99e8d0-c1d5-4071-b915-d240bbb1aed9": "Shipped",
  "3725360f-519b-4b18-a593-494d60a29c9f": "Delivered",
  "3c85a297-e9ce-400b-b42e-9f16853d69d6": "Cancelled",
};

/** The stage HubSpot gives an order the customer has received. */
export const KEHE_PO_DELIVERED_STAGE = "3725360f-519b-4b18-a593-494d60a29c9f";

/** Stages that mean the PO was cancelled (HubSpot's Is Canceled also counts). */
export const KEHE_PO_CANCELLED_STAGES = new Set(["3c85a297-e9ce-400b-b42e-9f16853d69d6"]);

/** Orders to KEHE with one of these hs_tags words are samples or replacements, not POs. */
export const KEHE_PO_NOT_A_PO_TAGS = ["sample", "replacement"];

/** The KEHE DC usually receives a PO 3 to 6 weeks after Leilo gets it. Past the end it is Late. */
export const KEHE_PO_LEAD_DAYS = { min: 21, max: 42 };

/** Measured deliveries a DC needs before its own lead times replace the 3 to 6 week window. */
export const KEHE_PO_MEASURED_LEAD_MIN = 2;

/** KEHE can book a PO a few days before the HubSpot order is dated (the order is entered after the PO arrives). */
export const KEHE_PO_BOOKING_LEAD_DAYS = 4;

/** At the first stock report, POs older than this are taken as already received. */
export const KEHE_PO_SEED_WINDOW_DAYS = 63;

/** A PO drop matches PO lines within this many units, or 1% of the drop, whichever is more. */
export const KEHE_PO_ROUNDING_UNITS = 2;

/** POs on the Data issues page: dated within this many days. */
export const KEHE_PO_ISSUE_DAYS = 180;

/** KEHE DCs' states, to check a shipping-address match (Aurora CO is a DC, Aurora IL is not). */
export const KEHE_DC_STATES: Record<string, string> = {
  "01": "FL",
  "12": "CO",
  "14": "AZ",
  "16": "IN",
  "18": "IL",
  "19": "TX",
  "25": "OR",
  "27": "MD",
  "31": "FL",
  "33": "CA",
  "41": "CA",
  "45": "CA",
  "46": "OR",
  "55": "GA",
};

/** Shipping cities beyond the KEHE invoice list (src/lib/sources/kehe/dc.ts) that are a DC's address. */
export const KEHE_PO_EXTRA_CITIES: Record<string, string> = {
  "fort worth": "19",
};
