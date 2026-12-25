import { Tile } from "@/components/directory/directory-ui";
import { formatMoney } from "@/components/directory/format";
import { runRateWindowLabel, type ParentRunRate, type RunRate } from "@/lib/run-rate";

/** "Too early": under 60 days since the first paid order. Shown, never averaged. */
export function TooEarlyBadge() {
  return (
    <span
      title="Under 60 days since the first paid order. Shown, but left out of every average."
      className="badge badge-neutral ml-1.5 shrink-0 align-middle"
    >
      Too early
    </span>
  );
}

/** A monthly run rate for a table cell: the amount, with "Too early" beside it when it applies. */
export function RunRateValue({ monthly, tooEarly }: { monthly: number | null | undefined; tooEarly?: boolean }) {
  if (monthly == null || !Number.isFinite(monthly)) return <span className="text-muted">—</span>;
  return (
    <span className="whitespace-nowrap">
      <span className={tooEarly ? "text-muted" : undefined}>{formatMoney(monthly)}</span>
      {tooEarly ? <TooEarlyBadge /> : null}
    </span>
  );
}

const RUN_RATE_LABEL = "Avg monthly revenue";

/** Headline tile for one location: the monthly figure, the annual figure and the window it used. */
export function LocationRunRateTile({ rate, info }: { rate: (RunRate & { selfDistribution?: boolean; share?: number }) | null; info: string }) {
  if (!rate) return <Tile label={RUN_RATE_LABEL} value="—" detail="No paid orders yet" info={info} />;
  const parts = [
    `${formatMoney(rate.annual)} a year`,
    runRateWindowLabel(rate),
    rate.selfDistribution && rate.share && rate.share > 1 ? `Chain's ÷ ${rate.share} active locations` : null,
    rate.tooEarly ? `Too early: ${rate.daysAsCustomer} days since the first order, not in averages` : null,
  ];
  return (
    <Tile
      label={RUN_RATE_LABEL}
      value={<RunRateValue monthly={rate.monthly} tooEarly={rate.tooEarly} />}
      detail={parts.filter(Boolean).join(" · ")}
      info={info}
    />
  );
}

/** Headline tile for a parent: the average of its locations (or a self-distribution chain's own figure). */
export function ParentRunRateTile({ rate, info }: { rate: ParentRunRate; info: string }) {
  if (rate.chain) {
    return (
      <Tile
        label={RUN_RATE_LABEL}
        value={<RunRateValue monthly={rate.chain.monthly} tooEarly={rate.chain.tooEarly} />}
        detail={[`${formatMoney(rate.chain.annual)} a year`, "Self-distribution chain: all its revenue", runRateWindowLabel(rate.chain)].join(" · ")}
        info={info}
      />
    );
  }
  const counted = `Average of ${rate.counted.toLocaleString()} ${rate.counted === 1 ? "location" : "locations"}`;
  const early = rate.tooEarlyCount ? `${rate.tooEarlyCount.toLocaleString()} too early, not counted` : null;
  return (
    <Tile
      label={RUN_RATE_LABEL}
      value={<RunRateValue monthly={rate.monthly} tooEarly={rate.tooEarly} />}
      detail={
        rate.monthly == null
          ? "No location with revenue in the last 12 full months"
          : [rate.annual == null ? null : `${formatMoney(rate.annual)} a year`, rate.tooEarly ? null : counted, early].filter(Boolean).join(" · ")
      }
      info={info}
    />
  );
}
