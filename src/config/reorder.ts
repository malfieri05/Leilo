/** Reorder Radar settings. Change them here, not in the code. */

/** Days with a paid order a location needs before it is scored. */
export const REORDER_MIN_ORDERS = 3;

/** A location is overdue once the days since its last order pass this many times its typical gap. */
export const REORDER_OVERDUE_TIMES = 1.5;

/** Same cutoff as customer status: this many days without an order and a location is no longer active. */
export const REORDER_PAST_DAYS = 180;
