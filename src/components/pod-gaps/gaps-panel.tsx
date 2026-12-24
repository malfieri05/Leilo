import Link from "next/link";
import { EmptyRows } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { FlavorDot, LostList, MissingList, OpportunityList } from "@/components/pod-gaps/gap-bits";
import {
  GAP_KINDS,
  accountGaps,
  gapRow,
  kindLabel,
  neverOrderedNotes,
  notShownLine,
  type GapKind,
  type GapRow,
  type GapSnapshot,
} from "@/lib/pod-gaps/model";
import { industryKey } from "@/lib/product-fit/model";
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

/** One location's missing flavors, product opportunities and lost PODs. */
const DISTRIBUTOR_NOTE = "Distributors and sub-distributors are not retail stores, so POD Gaps leaves them out.";

export function LocationGapsPanel({
  snapshot,
  locationId,
  distributor = false,
}: {
  snapshot: GapSnapshot;
  locationId: string;
  /** A distributor Industry Type: not in POD Gaps. */
  distributor?: boolean;
}) {
  const input = snapshot.locations.find((row) => row.id === locationId);
  const row = input ? gapRow(input, snapshot) : null;
  const notes = row ? neverOrderedNotes(row, snapshot.fit) : [];
  const notShown = notShownLine(notes);
  return (
    <Panel title="POD gaps" infoTip={GAP_TIPS.location} action={<Link href="/pod-gaps" className="text-sm text-muted underline">All POD gaps</Link>}>
      {!row ? (
        <EmptyRows>{distributor ? DISTRIBUTOR_NOTE : "No paid retailer orders, so there is nothing to compare."}</EmptyRows>
      ) : (
        <div className="grid gap-5 sm:grid-cols-3">
          <Section title="Missing flavors" tip={GAP_TIPS.missing}>
            <MissingList missing={row.missing} unknown={row.flavorsUnknown} />
          </Section>
          <Section title="Product opportunities" tip={GAP_TIPS.opportunity}>
            <OpportunityList notes={notes.filter((note) => note.fit)} />
            {notShown ? <p className="mt-1.5 text-xs text-muted">{notShown}</p> : null}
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
  distributor = false,
}: {
  snapshot: GapSnapshot;
  accountId: string;
  accountName: string;
  /** A distributor Industry Type: not in POD Gaps. */
  distributor?: boolean;
}) {
  const rows: GapRow[] = snapshot.locations.filter((row) => row.accountId === accountId).map((row) => gapRow(row, snapshot));
  const account = accountGaps(rows, snapshot);
  const fitNotes = accountFitNotes(rows, account.opportunities.map((entry) => entry.kind), snapshot);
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
        <EmptyRows>{distributor ? DISTRIBUTOR_NOTE : "No paid retailer orders, so there is nothing to compare."}</EmptyRows>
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
            <Section title="Product opportunities" tip={GAP_TIPS.accountOpportunities}>
              {account.opportunities.length ? (
                <ul className="flex flex-col gap-1">
                  {account.opportunities.map((entry) => (
                    <li key={entry.kind}>
                      {kindLabel(entry.kind)}: opportunity at{" "}
                      <span className="tabular-nums">
                        {formatCount(entry.stores)} of {formatCount(entry.of)}
                      </span>{" "}
                      active {entry.of === 1 ? "location" : "locations"}
                      {fitNotes.reasons.get(entry.kind) ? <span className="block text-xs text-muted">{fitNotes.reasons.get(entry.kind)}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-muted">None at its active locations</span>
              )}
              {fitNotes.notShown ? <p className="mt-1.5 text-xs text-muted">{fitNotes.notShown}</p> : null}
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
                    Product opportunities <InfoTip text={GAP_TIPS.opportunity} ariaLabel="How product opportunities are counted" />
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

/**
 * Reasons for an account's product opportunities, from its active locations. When they share one Industry Type each
 * opportunity gets its reason; types none of them flag get a "Not shown" line.
 */
function accountFitNotes(rows: readonly GapRow[], shown: readonly GapKind[], snapshot: GapSnapshot) {
  const active = rows.filter((row) => row.active);
  const industries = [...new Set(active.map((row) => industryKey(row.industry)))];
  const hidden = GAP_KINDS.filter((kind) => !shown.includes(kind) && active.some((row) => row.never.includes(kind)));
  if (industries.length !== 1) {
    return {
      reasons: new Map<GapKind, string>(),
      notShown: hidden.length ? `Not shown: ${hidden.map(kindLabel).join(", ")}, not a fit for these stores' Industry Types` : null,
    };
  }
  const industry = industries[0];
  const notes = neverOrderedNotes({ never: [...shown, ...hidden], industry }, snapshot.fit);
  return {
    reasons: new Map(notes.filter((note) => note.fit).map((note) => [note.kind, note.reason])),
    notShown: notShownLine(notes),
  };
}
