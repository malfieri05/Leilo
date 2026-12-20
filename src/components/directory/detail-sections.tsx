import { Panel } from "@/components/panel";
import {
  DataTable,
  EmptyRows,
  NameLink,
  Td,
  Th,
} from "@/components/directory/directory-ui";
import { MONTH_LABELS, formatCount, formatDay, formatMoney } from "@/components/directory/format";
import type { ContactRow, DetailExtras, DistributorMonthly, SkuRow } from "@/lib/directory/types";

export function MonthlyRevenuePanel({ monthly, title }: { monthly: DetailExtras["monthly"]; title: string }) {
  const hasAny = monthly.current.some((value) => value > 0) || monthly.prior.some((value) => value > 0);
  return (
    <Panel title={title} action="Paid revenue by month">
      {hasAny ? (
        <DataTable>
          <thead>
            <tr>
              <Th>Month</Th>
              <Th right>{monthly.currentYear}</Th>
              <Th right>{monthly.priorYear}</Th>
            </tr>
          </thead>
          <tbody>
            {MONTH_LABELS.map((label, index) => (
              <tr key={label}>
                <Td>{label}</Td>
                <Td right>{formatMoney(monthly.current[index] ?? 0)}</Td>
                <Td right muted>
                  {formatMoney(monthly.prior[index] ?? 0)}
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        <EmptyRows>No paid revenue in {monthly.priorYear} or {monthly.currentYear}.</EmptyRows>
      )}
    </Panel>
  );
}

export function DistributorMonthlyPanel({ monthly }: { monthly: DistributorMonthly }) {
  const hasAny = monthly.salesTo.some((value) => value > 0) || monthly.salesThrough.some((value) => value > 0);
  return (
    <Panel title="Sales by month" action={String(monthly.year)}>
      {hasAny ? (
        <DataTable>
          <thead>
            <tr>
              <Th>Month</Th>
              <Th right>Sales to distributor</Th>
              <Th right>Sales through distributor</Th>
            </tr>
          </thead>
          <tbody>
            {MONTH_LABELS.map((label, index) => (
              <tr key={label}>
                <Td>{label}</Td>
                <Td right>{formatMoney(monthly.salesTo[index] ?? 0)}</Td>
                <Td right>{formatMoney(monthly.salesThrough[index] ?? 0)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        <EmptyRows>No paid sales in {monthly.year}.</EmptyRows>
      )}
    </Panel>
  );
}

export function OrdersPanel({ extras }: { extras: DetailExtras }) {
  return (
    <Panel title="Order history" action={`${formatCount(extras.orders.length)} of ${formatCount(extras.orderCount)} orders`}>
      {extras.orders.length === 0 ? (
        <EmptyRows>No paid orders.</EmptyRows>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>Shipped</Th>
              <Th>Order</Th>
              <Th>Location</Th>
              <Th>Channel</Th>
              <Th right>Revenue</Th>
            </tr>
          </thead>
          <tbody>
            {extras.orders.map((order) => (
              <tr key={order.id}>
                <Td>{formatDay(order.shipDate)}</Td>
                <Td muted>{order.reference}</Td>
                <Td>
                  <NameLink href={`/locations/${order.locationId}`}>{order.locationName}</NameLink>
                </Td>
                <Td>
                  {order.channel}
                  {order.partner ? <span className="text-muted"> ({order.partner})</span> : null}
                </Td>
                <Td right>{formatMoney(order.revenue)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Panel>
  );
}

export function SkuPanel({
  title,
  skus,
  notCarried,
  extra,
}: {
  title: string;
  skus: SkuRow[];
  notCarried: { sku: string; name: string }[];
  extra?: string;
}) {
  return (
    <Panel
      title={title}
      action={`${formatCount(skus.length)} carried`}
      infoTip="SKUs ordered in the last 90 days. There is no authorized-SKU list in the data, so SKUs not carried means sold elsewhere in the company in the last 12 months but not here."
    >
      {skus.length === 0 ? (
        <EmptyRows>No SKUs ordered in the last 90 days.</EmptyRows>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Product</Th>
              <Th right>Revenue (period)</Th>
              <Th>Last ordered</Th>
              {extra ? <Th right>{extra}</Th> : null}
            </tr>
          </thead>
          <tbody>
            {skus.map((sku) => (
              <tr key={sku.sku}>
                <Td muted>{sku.sku}</Td>
                <Td>{sku.name}</Td>
                <Td right>{formatMoney(sku.periodRevenue)}</Td>
                <Td>{formatDay(sku.lastOrdered)}</Td>
                {extra ? <Td right>{formatCount(sku.locations)}</Td> : null}
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {notCarried.length ? (
        <p className="mt-3 text-sm text-muted">
          <span className="font-medium text-heading">Not carried: </span>
          {notCarried.map((sku) => sku.name || sku.sku).join(", ")}
        </p>
      ) : null}
    </Panel>
  );
}

export function ContactsPanel({ contacts }: { contacts: ContactRow[] }) {
  return (
    <Panel title="Contacts" action="Up to 3 from HubSpot">
      {contacts.length === 0 ? (
        <EmptyRows>No contacts synced for this company.</EmptyRows>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-medium text-heading">{contact.name}</span>
              {contact.jobTitle ? <span className="text-muted">{contact.jobTitle}</span> : null}
              {contact.email ? (
                <a href={`mailto:${contact.email}`} className="text-muted underline">
                  {contact.email}
                </a>
              ) : null}
              {contact.phone ? (
                <a href={`tel:${contact.phone}`} className="text-muted underline">
                  {contact.phone}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
