import { Suspense } from "react";
import { connection } from "next/server";
import { DataTable, EmptyRows, Td, Th } from "@/components/directory/directory-ui";
import { formatCount, formatDay } from "@/components/directory/format";
import { OldOrderChoiceButtons } from "@/components/old-order-choice";
import { Panel } from "@/components/panel";
import { loadOldOrderDuplicates } from "@/lib/data-issues/old-orders";
import { needsLook } from "@/lib/sources/old-order-duplicates";
import { hubspotCompanyRecordUrl, hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";

const TITLE = "Possible duplicate old orders";

/** Self-contained section: loads its own rows, live, and brings its own loading state. */
export function OldOrderDuplicates() {
  return (
    <Suspense
      fallback={
        <Panel title={TITLE} csv={false}>
          <p className="text-sm text-muted">Loading…</p>
        </Panel>
      }
    >
      <OldOrderDuplicatesRows />
    </Suspense>
  );
}

async function OldOrderDuplicatesRows() {
  await connection();
  const result = await loadOldOrderDuplicates();
  if (!result.ok) {
    return (
      <Panel title={TITLE} csv={false}>
        <p className="text-sm text-hibiscus">{result.message}</p>
      </Panel>
    );
  }
  const waiting = result.rows.filter(needsLook).length;
  return (
    <div id="old_order_duplicates" className="scroll-mt-4">
      <Panel title={TITLE} action={waiting ? `${formatCount(waiting)} to check` : "Nothing to check"}>
        <p className="mb-3 text-sm text-muted">
          Direct orders from 2022 and 2023 (#FL- and Airgoods numbers) that look like a sale ARK already has. An order here
          counts in no total until someone picks Keep. Exclude keeps it out. You can change a choice later. Nothing
          changes in HubSpot.
          {result.canChoose ? "" : " Only admins can choose."}
        </p>
        {result.rows.length === 0 ? (
          <EmptyRows>None found.</EmptyRows>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Company</Th>
                <Th>Order</Th>
                <Th>Date</Th>
                <Th right>Amount</Th>
                <Th>Looks like</Th>
                <Th>Count it?</Th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.externalId}>
                  <Td>
                    <RecordLink url={hubspotCompanyRecordUrl(row.companyId)}>{row.companyName}</RecordLink>
                  </Td>
                  <Td nowrap>
                    <RecordLink url={hubspotOrderRecordUrl(row.orderObjectId)}>{row.orderNumber}</RecordLink>
                  </Td>
                  <Td nowrap muted>
                    {formatDay(row.date)}
                  </Td>
                  <Td right>{money(row.amount)}</Td>
                  <Td nowrap>
                    <RecordLink url={hubspotOrderRecordUrl(row.matchObjectId)}>{row.matchNumber}</RecordLink>
                    <span className="block text-xs text-muted">
                      {[formatDay(row.matchDate), row.matchAmount == null ? null : money(row.matchAmount)].filter(Boolean).join(", ")}
                    </span>
                  </Td>
                  <Td>
                    <OldOrderChoiceButtons
                      externalId={row.externalId}
                      orderNumber={row.orderNumber}
                      choice={row.choice}
                      chosen={row.chosenAt ? `${row.chosenBy ?? "Someone"}, ${chosenDay(row.chosenAt)}` : null}
                      canChoose={result.canChoose}
                    />
                    {row.checkAgain ? (
                      <p className="mt-1 text-xs text-hibiscus">The order it matched no longer counts, so this sale is in no total. Check it again.</p>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>
    </div>
  );
}

function RecordLink({ url, children }: { url: string | null; children: React.ReactNode }) {
  if (!url) return <span className="text-heading">{children}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="name-link" title="Open in HubSpot">
      {children}
    </a>
  );
}

/** The app's day (Pacific), not the UTC one. */
function chosenDay(at: string) {
  return formatDay(new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }));
}

/** Cents matter here: the amounts are what is being compared. */
function money(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
