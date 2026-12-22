"use client";

import { useEffect, useRef, useState } from "react";
import { loadNewCustomerOrdersAction } from "@/app/(dashboard)/new-customers/actions";
import { formatCount, formatDay, formatMoney } from "@/components/directory/format";
import { NameLink } from "@/components/directory/directory-ui";
import { SheetCsv } from "@/components/table-csv";
import { dsdPartnerBySlug } from "@/config/dsd-partners";
import { hubspotOrderRecordUrl } from "@/lib/hubspot-record-url";
import { locationHref } from "@/lib/directory/links";
import type { NcChannel } from "@/lib/new-customers/model";
import type { NcOrder } from "@/lib/new-customers/orders";
import type { ExportCell, ExportSheet } from "@/lib/export/types";

export type NcDrawerTarget = {
  id: string;
  name: string;
  /** The first order day: the first-ever one, or the first one in the new channel. */
  from: string;
  /** For a new channel: only the first order in this channel is marked as the first. */
  channel: NcChannel | null;
  subtitle: string;
};

/** The first order's line items and every paid order since, read when the drawer opens. */
export function NcDrawer({ target, onClose }: { target: NcDrawerTarget; onClose: () => void }) {
  const [state, setState] = useState<{ key: string; orders: NcOrder[] | null; error: string | null }>({ key: "", orders: null, error: null });
  const closeRef = useRef<HTMLButtonElement>(null);
  const key = `${target.id}:${target.from}`;

  useEffect(() => {
    let live = true;
    loadNewCustomerOrdersAction(target.id, target.from).then(
      (result) => live && setState({ key, orders: result.ok ? result.orders : null, error: result.ok ? null : result.message }),
      () => live && setState({ key, orders: null, error: "The orders could not be loaded. Try again." }),
    );
    return () => {
      live = false;
    };
  }, [key, target.id, target.from]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ready = state.key === key;
  const orders = ready ? state.orders : null;
  const isFirst = (order: NcOrder) => order.date === target.from && (!target.channel || order.channel === target.channel);
  const first = orders?.filter(isFirst) ?? [];
  const later = orders?.filter((order) => !isFirst(order)) ?? [];
  const total = (orders ?? []).reduce((sum, order) => sum + order.amount, 0);

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-deep/40" aria-label="Close orders" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="nc-drawer-title"
        className="relative flex h-full w-full flex-col border-l border-line bg-paper shadow-[var(--menu-shadow)] sm:w-[min(calc(100%-4rem),52rem)]"
      >
        <header className="border-b border-line px-4 py-5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="nc-drawer-title" className="font-display text-[1.625rem] leading-[1.15] text-heading">
                <NameLink href={locationHref(target.id)}>{target.name}</NameLink>
              </h2>
              <p className="mt-1 text-sm text-muted">{target.subtitle}</p>
            </div>
            <button
              ref={closeRef}
              type="button"
              aria-label="Close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-lg leading-none text-muted transition-colors hover:border-heading hover:text-heading"
              onClick={onClose}
            >
              ×
            </button>
          </div>
          {orders ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span>
                {formatCount(orders.length)} paid order{orders.length === 1 ? "" : "s"} since {formatDay(target.from)}, {formatMoney(total)}
              </span>
              <SheetCsv title={`${target.name} orders`} sheet={ordersSheet(orders)} />
            </div>
          ) : null}
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-6 sm:px-6">
          {!ready ? <p className="pt-4 text-sm text-muted">Loading orders…</p> : null}
          {ready && state.error ? <p className="pt-4 text-sm text-negative">{state.error}</p> : null}
          {orders ? (
            <>
              <h3 className="pt-5 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
                {target.channel ? `First ${target.channel} order` : "First order"}
              </h3>
              {first.length ? first.map((order) => <OrderCard key={order.id} order={order} open />) : <p className="pt-2 text-sm text-muted">Not found.</p>}
              <h3 className="pt-6 text-xs font-semibold uppercase tracking-[0.1em] text-muted">Every order since</h3>
              {later.length ? (
                later.map((order) => <OrderCard key={order.id} order={order} />)
              ) : (
                <p className="pt-2 text-sm text-muted">No paid orders since.</p>
              )}
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function OrderCard({ order, open = false }: { order: NcOrder; open?: boolean }) {
  const href = hubspotOrderRecordUrl(order.hubspotId);
  const partner = order.partner ? (dsdPartnerBySlug(order.partner)?.label ?? order.partner) : null;
  return (
    <details open={open} className="group mt-2 rounded-xl border border-line bg-canvas/40">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
        <span className="w-24 shrink-0 font-medium text-heading tabular-nums">{formatDay(order.date)}</span>
        <span className="min-w-0 flex-1">
          {order.number ?? "Order"} · {order.channel}
          {partner ? ` · ${partner}` : ""}
        </span>
        <span className="font-semibold text-heading tabular-nums">{formatMoney(order.amount)}</span>
        <span aria-hidden className="text-muted transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-line px-3 pb-3">
        {order.lines.length ? (
          <table className="data-table w-full text-left text-sm">
            <thead>
              <tr>
                <th>Line item</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line, index) => (
                <tr key={index}>
                  <td>
                    {line.name}
                    {line.sku && line.sku !== line.name ? <span className="text-muted"> · {line.sku}</span> : null}
                  </td>
                  <td className="text-right tabular-nums">{line.quantity == null ? "—" : formatCount(line.quantity)}</td>
                  <td className="text-right tabular-nums">{formatMoney(line.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="pt-2 text-sm text-muted">No line items were synced for this order.</p>
        )}
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="name-link mt-2 inline-block text-xs">
            Open in HubSpot
          </a>
        ) : null}
      </div>
    </details>
  );
}

function ordersSheet(orders: NcOrder[]): ExportSheet {
  return {
    name: "Orders",
    columns: [
      { key: "date", header: "Order date", kind: "date" as const },
      { key: "number", header: "Order", kind: "text" as const },
      { key: "channel", header: "Channel", kind: "text" as const },
      { key: "partner", header: "DSD partner", kind: "text" as const },
      { key: "line", header: "Line item", kind: "text" as const },
      { key: "sku", header: "SKU", kind: "text" as const },
      { key: "quantity", header: "Quantity", kind: "number" as const },
      { key: "amount", header: "Line amount", kind: "money" as const },
      { key: "total", header: "Order total", kind: "money" as const },
    ],
    rows: orders.flatMap((order): Record<string, ExportCell>[] => {
      const base = {
        date: order.date,
        number: order.number,
        channel: order.channel,
        partner: order.partner ? (dsdPartnerBySlug(order.partner)?.label ?? order.partner) : null,
        total: order.amount,
      };
      return order.lines.length
        ? order.lines.map((line) => ({ ...base, line: line.name, sku: line.sku, quantity: line.quantity, amount: line.amount }))
        : [{ ...base, line: null, sku: null, quantity: null, amount: null }];
    }),
  };
}
