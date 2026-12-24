import Link from "next/link";
import { EmptyRows } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { FlavorDot, LostList, MissingList, NeverList } from "@/components/pod-gaps/gap-bits";
import {
  GAP_KINDS,
  accountGaps,
  gapRow,
  kindLabel,
  type GapRow,
  type GapSnapshot,
} from "@/lib/pod-gaps/model";
import { GAP_TIPS } from "@/lib/pod-gaps/tips";

function Section({ title, tip, children }: { title: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
        {title}
        {tip ? <InfoTip text={tip} ariaLabel={`How ${title} is counted`} /> : null}
      </h3>
      <div className="text-sm">{children}</div>
    </div>
  );
}

/** One location's missing flavors, never-ordered types and lost PODs. */
export function LocationGapsPanel({ snapshot, locationId }: { snapshot: GapSnapshot; locationId: string }) {
  const input = snapshot.locations.find((row) => row.id === locationId);
  const row = input ? gapRow(input, snapshot) : null;
  return (
    <Panel title="POD gaps" infoTip={GAP_TIPS.location} action={<Link href="/pod-gaps" className="text-sm text-muted underline">All POD gaps</Link>}>
      {!row ? (
        <EmptyRows>No paid retailer orders, so there is nothing to compare.</EmptyRows>
      ) : (
        <div className="grid gap-5 sm:grid-cols-3">
          <Section title="Missing flavors" tip={GAP_TIPS.missing}>
            <MissingList missing={row.missing} unknown={row.flavorsUnknown} />
          </Section>
          <Section title="Never ordered" tip={GAP_TIPS.never}>
            <NeverList never={row.opportunities} />
          </Section>
          <Section title="Lost PODs" tip={GAP_TIPS.lost}>
            <LostList lost={row.lost} />
          </Section>
        </div>
      )}
    </Panel>
  );
}

/** An account rolled up from its locations: per flavor, ordering stores carrying it, and the gaps by location. */
export function AccountGapsPanel({
  snapshot,
  accountId,
  accountName,
}: {
  snapshot: GapSnapshot;
  accountId: string;
  accountName: string;
}) {
  const rows: GapRow[] = snapshot.locations.filter((row) => row.accountId === accountId).map((row) => gapRow(row, snapshot));
  const account = accountGaps(rows, snapshot);
  const listHref = `/pod-gaps?show=all&q=${encodeURIComponent(accountName)}`;
  return (
    <Panel
      title="POD gaps"
      infoTip={GAP_TIPS.account}
      action={
        rows.length ? (
          <Link href={listHref} className="text-sm text-muted underline">
            Locations with gaps
          </Link>
        ) : null
      }
    >
      {!rows.length ? (
        <EmptyRows>No paid retailer orders, so there is nothing to compare.</EmptyRows>
      ) : (
        <div className="grid gap-6 min-[900px]:grid-cols-[3fr_2fr]">
          <Section title={`Ordering stores carrying each, of ${formatCount(account.orderingStores)}`} tip={GAP_TIPS.account}>
            <table className="data-table w-full text-left text-sm">
              <tbody>
                {account.flavors.map((row) => (
                  <tr key={`${row.kind}-${row.flavor}`}>
                    <td>
                      <span className="flex items-center gap-2">
                        <FlavorDot flavor={row.flavor} />
                        {row.flavor}
                        {row.kind === "powder" ? <span className="text-muted">(Kava powder)</span> : null}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">
                      <span className={row.stores === 0 ? "font-semibold text-heading" : ""}>
                        {formatCount(row.stores)} of {formatCount(account.orderingStores)}
                      </span>
                    </td>
                  </tr>
                ))}
                {account.kinds
                  .filter((row) => row.kind === "extract" || row.kind === "flakes")
                  .map((row) => (
                    <tr key={row.kind}>
                      <td>{kindLabel(row.kind)}</td>
                      <td className="text-right tabular-nums">
                        {formatCount(row.stores)} of {formatCount(account.orderingStores)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Section>
          <div className="flex flex-col gap-5">
            <Section title="Never ordered by any location" tip={GAP_TIPS.never}>
              <NeverList never={account.never} />
            </Section>
            <Section title="Locations with gaps">
              <ul className="flex flex-col gap-1">
                <li className="flex justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    Missing flavors <InfoTip text={GAP_TIPS.missing} ariaLabel="How missing flavors are counted" />
                  </span>
                  <span className="tabular-nums">{formatCount(account.locations.missing)}</span>
                </li>
                <li className="flex justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    Never-ordered types <InfoTip text={GAP_TIPS.never} ariaLabel="How never-ordered types are counted" />
                  </span>
                  <span className="tabular-nums">{formatCount(account.locations.opportunity)}</span>
                </li>
                <li className="flex justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    Lost PODs <InfoTip text={GAP_TIPS.lost} ariaLabel="How lost PODs are counted" />
                  </span>
                  <span className="tabular-nums">
                    {formatCount(account.locations.lost)} ({formatCount(account.lostPods)} PODs)
                  </span>
                </li>
              </ul>
            </Section>
            <p className="text-xs text-muted">
              {GAP_KINDS.length} product types are counted apart: {GAP_KINDS.map(kindLabel).join(", ")}.
            </p>
          </div>
        </div>
      )}
    </Panel>
  );
}
