import { getSql, hasDatabase, leiloOrganizationId, publicError } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { ncPaidOrdersSql } from "@/lib/new-customers/load";
import type { NcChannel } from "@/lib/new-customers/model";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";

export type NcOrderLine = { name: string; sku: string | null; quantity: number | null; amount: number };

export type NcOrder = {
  id: string;
  number: string | null;
  hubspotId: string | null;
  date: string;
  channel: NcChannel;
  partner: string | null;
  amount: number;
  lines: NcOrderLine[];
};

export type NcOrdersResult = { ok: true; orders: NcOrder[] } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A location's paid orders from `from` through `today`, oldest first, with their line items. The page's own order rules. */
export async function loadNewCustomerOrders(locationId: string, from: string, today: string): Promise<NcOrdersResult> {
  if (!UUID.test(locationId) || !DAY.test(from) || !DAY.test(today)) return { ok: false, message: "That location could not be read." };
  const sql = hasDatabase() ? getSql() : null;
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    const organizationId = await leiloOrganizationId(sql);
    const rows = asRows(
      await sql.query(
        `WITH ${hubspotIndustryCte()}, ${ncPaidOrdersSql()}
         SELECT p.order_id, p.ship_date::text AS day, p.channel, p.partner, p.revenue,
                o.hubspot_order_name, o.hubspot_object_id,
                (SELECT json_agg(json_build_array(COALESCE(NULLIF(btrim(l.line_name), ''), NULLIF(btrim(l.sku), ''), 'Unnamed line'),
                                                  NULLIF(btrim(l.sku), ''), l.quantity, l.revenue) ORDER BY l.revenue DESC NULLS LAST)
                   FROM order_lines l WHERE l.order_id = p.order_id) AS lines
         FROM paid p JOIN orders o ON o.id = p.order_id
         WHERE p.loc_id = $3::uuid AND p.ship_date >= $4::date
         ORDER BY p.ship_date, p.revenue DESC, p.order_id`,
        [organizationId, today, locationId, from],
      ),
    );
    return {
      ok: true,
      orders: rows.map((row) => ({
        id: str(row.order_id),
        number: blank(row.hubspot_order_name),
        hubspotId: blank(row.hubspot_object_id),
        date: dateOnly(row.day)!,
        channel: str(row.channel) as NcChannel,
        partner: str(row.channel) === "DSD" ? blank(row.partner) : null,
        amount: num(row.revenue),
        lines: ((row.lines as unknown[][] | null) ?? []).map(([name, sku, quantity, amount]) => ({
          name: str(name),
          sku: blank(sku),
          quantity: quantity == null ? null : num(quantity),
          amount: num(amount),
        })),
      })),
    };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}
