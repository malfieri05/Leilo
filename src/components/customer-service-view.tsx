"use client";

import { useMemo, useState, type ReactNode } from "react";
import { openDurationLabel } from "@/lib/sources/hubspot-tickets";
import type { CustomerServiceBoard, CustomerServiceTicket } from "@/lib/sources/customer-service-overview";

const CARDS_PER_COLUMN = 40;

type TicketScope = "all" | "open" | "unassigned";

function formatWhen(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatCreateDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
}

function priorityClass(priority: string | null) {
  if (!priority) return "bg-line";
  const key = priority.toLowerCase();
  if (key.includes("high") || key.includes("urgent")) return "bg-hibiscus";
  if (key.includes("low")) return "bg-sky/70";
  return "bg-gold";
}

export function CustomerServiceView({ board }: { board: CustomerServiceBoard }) {
  const [scope, setScope] = useState<TicketScope>("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [columnLimits, setColumnLimits] = useState<Record<string, number>>({});

  const owners = useMemo(() => {
    const names = new Set<string>();
    for (const ticket of board.tickets) {
      if (ticket.ownerName) names.add(ticket.ownerName);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [board.tickets]);

  const priorities = useMemo(() => {
    const values = new Set<string>();
    for (const ticket of board.tickets) {
      if (ticket.priority) values.add(ticket.priority);
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [board.tickets]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return board.tickets.filter((ticket) => {
      if (scope === "open" && ticket.isClosed) return false;
      if (scope === "unassigned" && ticket.ownerName) return false;
      if (ownerFilter !== "all" && ticket.ownerName !== ownerFilter) return false;
      if (priorityFilter !== "all" && ticket.priority !== priorityFilter) return false;
      if (!query) return true;
      const haystack = [ticket.subject, ticket.description ?? "", ticket.ownerName ?? ""].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [board.tickets, scope, ownerFilter, priorityFilter, search]);

  const ticketsByStage = useMemo(() => {
    const map = new Map<string, CustomerServiceTicket[]>();
    for (const stage of board.stages) map.set(stage.id, []);
    for (const ticket of filtered) {
      const bucket = map.get(ticket.stageId);
      if (!bucket) continue;
      bucket.push(ticket);
    }
    return map;
  }, [board.stages, filtered]);

  const selected =
    selectedId == null ? null : (board.tickets.find((ticket) => ticket.id === selectedId) ?? null);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-paper px-4 py-3 sm:px-5 sm:py-4">
        <TicketScopeBar scope={scope} onScope={setScope} pipelineLabel={board.pipelineLabel} count={filtered.length} />
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-cream/60 px-3 py-2 text-sm">
            <span className="text-muted">Search</span>
            <input
              className="w-full bg-transparent text-ink outline-none"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Ticket name or description"
            />
          </label>
          <FilterSelect label="Ticket owner" value={ownerFilter} onChange={setOwnerFilter}>
            <option value="all">All owners</option>
            {owners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Priority" value={priorityFilter} onChange={setPriorityFilter}>
            <option value="all">Any priority</option>
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </FilterSelect>
        </div>
        {board.syncNote && board.tickets.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-heading">{board.syncNote}</p>
        ) : null}
        <p className="mt-3 text-xs text-muted">
          Synced from HubSpot {board.hubspotSyncedAt ? formatWhen(board.hubspotSyncedAt) : "—"}. Open a card for the
          full description; use HubSpot for assignments and replies.
        </p>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {board.stages.map((stage) => {
          const tickets = ticketsByStage.get(stage.id) ?? [];
          const limit = columnLimits[stage.id] ?? CARDS_PER_COLUMN;
          const visible = tickets.slice(0, limit);
          return (
            <section
              key={stage.id}
              className="flex w-[min(100%,17.5rem)] shrink-0 flex-col rounded-xl border border-line bg-[#f0f1f5]"
            >
              <header className="border-b border-line/80 px-3 py-2.5">
                <p className="text-sm font-semibold text-heading">
                  {stage.label}{" "}
                  <span className="font-normal text-muted">({tickets.length.toLocaleString()})</span>
                </p>
              </header>
              <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
                {visible.map((ticket) => (
                  <TicketCard
                    key={ticket.id}
                    ticket={ticket}
                    active={ticket.id === selectedId}
                    onSelect={() => setSelectedId(ticket.id)}
                  />
                ))}
                {tickets.length > visible.length ? (
                  <button
                    type="button"
                    className="rounded-lg border border-dashed border-line bg-paper/80 px-3 py-2 text-xs font-medium text-muted hover:border-sky hover:text-heading"
                    onClick={() =>
                      setColumnLimits((current) => ({
                        ...current,
                        [stage.id]: (current[stage.id] ?? CARDS_PER_COLUMN) + CARDS_PER_COLUMN,
                      }))
                    }
                  >
                    Load {Math.min(CARDS_PER_COLUMN, tickets.length - visible.length)} more
                  </button>
                ) : null}
                {tickets.length === 0 ? (
                  <p className="px-2 py-6 text-center text-xs text-muted">No tickets</p>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>

      {selected ? (
        <>
          <button
            type="button"
            aria-label="Close ticket detail"
            className="fixed inset-0 z-40 bg-slate-deep/40"
            onClick={() => setSelectedId(null)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line bg-paper shadow-2xl">
          <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-muted">{board.pipelineLabel}</p>
              <h2 className="font-display text-lg text-heading">{selected.subject}</h2>
              <p className="mt-1 text-sm text-muted">
                {selected.isClosed ? "Closed" : openDurationLabel(selected.createdAt, selected.closedAt)}
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg border border-line px-3 py-1 text-sm text-muted hover:text-heading"
              onClick={() => setSelectedId(null)}
            >
              Close
            </button>
          </header>
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
            <DetailRow label="Ticket status" value={selected.stageLabel} />
            <DetailRow label="Create date" value={formatCreateDate(selected.createdAt)} />
            <DetailRow label="Ticket owner" value={selected.ownerName ?? "Unassigned"} />
            <DetailRow label="Priority" value={selected.priority ?? "—"} />
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Ticket description</p>
              <p className="mt-2 whitespace-pre-wrap text-ink">
                {selected.description?.trim() ? selected.description : "No description on this ticket."}
              </p>
            </div>
            <a
              className="inline-flex text-sm font-medium text-[#0091ae] hover:underline"
              href={`https://app.hubspot.com/contacts/ticket/${selected.id}`}
              target="_blank"
              rel="noreferrer"
            >
              Open in HubSpot
            </a>
          </div>
          </aside>
        </>
      ) : null}
    </div>
  );
}

function TicketScopeBar(props: {
  scope: TicketScope;
  onScope: (scope: TicketScope) => void;
  pipelineLabel: string;
  count: number;
}) {
  const tabs: { id: TicketScope; label: string }[] = [
    { id: "all", label: "All tickets" },
    { id: "open", label: "Open tickets" },
    { id: "unassigned", label: "Unassigned" },
  ];
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => props.onScope(tab.id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              props.scope === tab.id
                ? "border-sky bg-sky/15 text-heading"
                : "border-line bg-paper text-muted hover:text-heading"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">
        <span className="font-medium text-heading">{props.pipelineLabel}</span> ·{" "}
        {props.count.toLocaleString()} tickets shown
      </p>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-sm">
      <span className="whitespace-nowrap text-muted">{label}</span>
      <select
        className="bg-transparent text-ink outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function TicketCard({
  ticket,
  active,
  onSelect,
}: {
  ticket: CustomerServiceTicket;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-lg border bg-paper px-3 py-3 text-left shadow-sm transition hover:border-sky/60 ${
        active ? "border-sky ring-1 ring-sky/30" : "border-line"
      }`}
    >
      <p className="text-sm font-semibold leading-snug text-[#0091ae]">{ticket.subject}</p>
      <p className="mt-1 text-xs text-muted">
        {ticket.isClosed ? "Closed" : openDurationLabel(ticket.createdAt, ticket.closedAt)}
      </p>
      <dl className="mt-3 space-y-1 text-xs text-ink">
        <div className="flex gap-1">
          <dt className="text-muted">Ticket owner:</dt>
          <dd>{ticket.ownerName ?? "Unassigned"}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted">Create date:</dt>
          <dd>{formatCreateDate(ticket.createdAt)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted">Status:</dt>
          <dd>{ticket.stageLabel}</dd>
        </div>
      </dl>
      {ticket.priority ? (
        <p className="mt-3 flex items-center gap-2 text-xs">
          <span className={`h-2 w-2 rounded-full ${priorityClass(ticket.priority)}`} />
          <span>{ticket.priority}</span>
        </p>
      ) : null}
      {ticket.description ? (
        <p className="mt-2 line-clamp-2 text-xs text-muted">{ticket.description}</p>
      ) : null}
    </button>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="font-medium text-heading">{value}</p>
    </div>
  );
}
