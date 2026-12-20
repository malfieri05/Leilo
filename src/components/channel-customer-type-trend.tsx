import { CustomerTypeTrendChart } from "@/components/customer-type-trend-chart";
import { Panel } from "@/components/panel";
import { channelCustomerTypeTrendTip } from "@/lib/sales-card-info";
import type { ChannelOrderingMethod } from "@/lib/sources/channel-trends";
import type { TrendSeries } from "@/lib/sources/trend-buckets";

export function ChannelCustomerTypeTrend({
  series,
  periodLabel,
  method,
}: {
  series: TrendSeries[];
  periodLabel: string;
  method: ChannelOrderingMethod;
}) {
  return (
    <Panel title="Customer type over time" action={periodLabel} variant="refined" infoTip={channelCustomerTypeTrendTip(method)}>
      <CustomerTypeTrendChart series={series} />
      <p className="mt-3 text-xs text-muted">
        Month-end counts for companies whose HubSpot ordering method includes {method}. Key, Mature, New, and At Risk
        come from paid order count and recency on {method} orders. Total customer locations is those four combined. Past customer locations
        use the current HubSpot Type, counted once the company has ordered on {method}.
      </p>
    </Panel>
  );
}
