export type DataGapCheck = {
  id: string;
  title: string;
  explanation: string;
  metric: "missing-industry" | "unclassified-orders";
};

/** One entry per check. Add a row here to show another finding on Sales Overview. */
export const DATA_GAP_CHECKS: DataGapCheck[] = [
  {
    id: "missing-industry",
    title: "Companies missing Industry Type",
    explanation: "HubSpot companies whose Industry Type is blank in HubSpot. Companies that have ordered are listed first.",
    metric: "missing-industry",
  },
  {
    id: "unclassified-orders",
    title: "Unclassified orders",
    explanation: "Orders in total revenue that are left off the Direct, KEHE, DSD, and UNFI cards.",
    metric: "unclassified-orders",
  },
];

export type DataGapCounts = {
  needsType: number;
  unclassifiedOrders: number;
  unclassifiedRevenue: number;
};
