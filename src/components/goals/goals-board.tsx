"use client";

import { useRef, useState } from "react";
import { saveGoalPrefsAction } from "@/app/(dashboard)/goals/actions";
import { CardChecks, Checklist, KpiTiles, NumberTable, type Frame, type GoalItem } from "@/components/goals/goal-tables";
import { QuartersTable } from "@/components/goals/quarters-table";
import { ChannelRetention, DirectRetention, QuarterlyRetention, RetentionPace } from "@/components/goals/retention-panels";
import { PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";
import { TableCsv } from "@/components/table-csv";
import type { GoalResult } from "@/lib/goals/evaluate";
import { GOAL_VIEWS, GOAL_VIEW_LABELS, type GoalPlan, type GoalSection, type GoalView } from "@/lib/goals/model";
import type { RetentionReport } from "@/lib/goals/retention";

export type GoalsData = {
  view: GoalView;
  closed: string[];
  year: number;
  today: string;
  started: boolean;
  plan: GoalPlan;
  results: Record<string, GoalResult>;
  retention: RetentionReport;
};

/** Everything a section needs to draw itself. */
type Board = GoalsData & { frame: Frame; isOpen: (id: string) => boolean; toggle: (id: string) => void };

export function GoalsBoard(props: GoalsData) {
  const [view, setView] = useState(props.view);
  const [closed, setClosed] = useState(() => new Set(props.closed));
  const saving = useRef(0);

  /** Saved a moment after the last click, so closing five sections is one write. */
  const remember = (nextView: GoalView, nextClosed: Set<string>) => {
    window.clearTimeout(saving.current);
    saving.current = window.setTimeout(() => void saveGoalPrefsAction(nextView, [...nextClosed]), 400);
  };
  const choose = (next: GoalView) => {
    setView(next);
    remember(next, closed);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
  };
  const toggle = (id: string) => {
    const next = new Set(closed);
    if (!next.delete(id)) next.add(id);
    setClosed(next);
    remember(view, next);
  };

  const board: Board = { ...props, view, frame: { year: props.year, started: props.started }, isOpen: (id) => !closed.has(id), toggle };
  const sections = props.plan.sections.filter((section) => section.view === view && !section.parentId && !section.archived);
  return (
    <>
      <PageHead>
        <SlideToggle label="Goals view" size="compact" value={view} onChange={choose} options={GOAL_VIEWS.map((id) => ({ id, label: GOAL_VIEW_LABELS[id] }))} />
      </PageHead>
      {!props.started ? (
        <p className="mb-2 text-xs text-muted">
          {props.year} progress and pace start Jan 1. {props.year - 1} numbers are to date and not final until Dec 31.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {sections.map((section) => (
          <Section key={section.id} section={section} board={board} />
        ))}
      </div>
    </>
  );
}

const itemsIn = (section: GoalSection, board: Board): GoalItem[] =>
  board.plan.placements.flatMap((placement) => {
    if (placement.sectionId !== section.id) return [];
    const goal = board.plan.goals.find((item) => item.id === placement.goalId);
    return goal && !goal.archived ? [{ goal, result: board.results[goal.id] }] : [];
  });
const isCheck = (item: GoalItem) => item.goal.type === "checkbox" || item.goal.type === "status";

/** A top-level section: a heading over cards that fill the width, column by column. */
function Section({ section, board }: { section: GoalSection; board: Board }) {
  const children = board.plan.sections.filter((item) => item.parentId === section.id && !item.archived);
  const own = itemsIn(section, board);
  const open = board.isOpen(section.id);
  if (section.layout === "kpi") {
    return (
      <section className="w-full" aria-label={section.title}>
        <KpiTiles items={own} frame={board.frame} />
        {section.note ? <p className="mt-1.5 text-xs text-warm">{section.note}</p> : null}
      </section>
    );
  }
  const cards = [...(own.length || !children.length || section.layout !== "auto" ? [section] : []), ...children];
  // Three columns on a 27" screen, two on a laptop. The retention tables need the most room.
  const width = `clamp(${cards.some((card) => card.layout !== "auto") ? 38 : 31}rem, 26vw, 44rem)`;
  // No more columns than the tallest card fills, so a long card beside short ones leaves no empty column.
  const heights = cards.map((card) => cardHeight(card, board));
  const columns = Math.min(cards.length, Math.round(heights.reduce((sum, height) => sum + height, 0) / Math.max(...heights)));
  const checks = [section, ...children].flatMap((card) => itemsIn(card, board)).filter((item) => item.goal.type === "checkbox");
  return (
    <section className="min-w-0 max-w-full" style={{ flex: open ? `${columns} 1 calc(${columns} * ${width})` : "1 1 100%" }}>
      <div className="mb-1.5 flex items-center gap-2 border-b border-line pb-1">
        <Collapse title={section.title} open={open} onClick={() => board.toggle(section.id)} heading="h2" />
        {checks.length ? (
          <span className="text-xs text-muted">
            {checks.filter((item) => item.goal.done).length} of {checks.length} done
          </span>
        ) : null}
      </div>
      {open ? (
        <div className="gap-3" style={{ columns: `${width} ${columns}` }}>
          {cards.map((card) => (
            <Card key={card.id} section={card} titled={card.id !== section.id} board={board} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** About how tall a card is, in rows. */
function cardHeight(section: GoalSection, board: Board) {
  const rows = itemsIn(section, board).reduce((sum, item) => sum + (isCheck(item) ? 1 : 1.2) + (item.goal.notes ? 0.6 : 0), 0);
  return 2 + Math.max(1, rows) + (section.layout === "auto" ? 0 : 5);
}

function Collapse({ title, open, onClick, heading: Heading }: { title: string; open: boolean; onClick: () => void; heading: "h2" | "h3" }) {
  return (
    <Heading className={`min-w-0 font-display font-semibold text-heading ${Heading === "h2" ? "text-lg leading-tight" : "text-sm"}`}>
      <button type="button" aria-expanded={open} onClick={onClick} className="flex items-center gap-1.5 text-left hover:text-link">
        <svg viewBox="0 0 12 12" aria-hidden className={`h-3 w-3 shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}>
          <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {title}
      </button>
    </Heading>
  );
}

function Card({ section, titled, board }: { section: GoalSection; titled: boolean; board: Board }) {
  const items = itemsIn(section, board);
  // A quarterly targets card draws its goals itself; one without targets still shows as a normal row.
  const quarterly = section.layout === "quarters" ? items.filter((item) => item.goal.quarterTargets && item.result.quarters) : [];
  const numbers = items.filter((item) => !isCheck(item) && !quarterly.includes(item));
  const checks = items.filter(isCheck);
  const open = !titled || board.isOpen(section.id);
  return (
    <div data-csv className="ark-surface ark-surface-flat @container mb-3 break-inside-avoid px-4 py-3">
      {titled || section.note ? (
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${open ? "mb-2" : ""}`}>
          {titled ? <Collapse title={section.title} open={open} onClick={() => board.toggle(section.id)} heading="h3" /> : null}
          {section.note ? <span className="badge badge-warning !py-0 text-[11px]">{section.note}</span> : null}
          <span className="ml-auto">
            <TableCsv title={section.title} />
          </span>
        </div>
      ) : null}
      {open ? (
        <>
          <Layout section={section} board={board} />
          {quarterly.length ? <QuartersTable items={quarterly} frame={board.frame} /> : null}
          {numbers.length ? <NumberTable items={numbers} frame={board.frame} /> : null}
          {numbers.length && checks.length ? <div className="border-t border-line" /> : null}
          {checks.length ? <Checklist items={checks} tags={board.view === "overall"} /> : null}
          {!items.length && section.layout === "auto" ? <p className="text-xs text-muted">No goals here yet.</p> : null}
          <CardChecks checks={quarterly.length ? [] : checksFor(items, board)} />
        </>
      ) : null}
    </div>
  );
}

function Layout({ section, board }: { section: GoalSection; board: Board }) {
  switch (section.layout) {
    case "retention-quarterly":
      return <QuarterlyRetention report={board.retention} />;
    case "retention-pace":
      return <RetentionPace report={board.retention} today={board.today} />;
    case "retention-channel":
      return <ChannelRetention report={board.retention} />;
    case "retention-direct":
      return <DirectRetention report={board.retention} />;
    default:
      return null;
  }
}

/** Sum checks whose parts are on this card: two or more of them, or all when there are fewer. */
function checksFor(items: GoalItem[], board: Board) {
  const here = new Set(items.map((item) => item.goal.id));
  const sets = new Map<string, { name: string; parentId: string; grouping: string; on: number }>();
  for (const link of board.plan.parents) {
    const parent = board.plan.goals.find((goal) => goal.id === link.parentId);
    if (!here.has(link.goalId) || !parent || parent.archived) continue;
    const key = `${link.parentId} ${link.grouping}`;
    const set = sets.get(key) ?? { name: parent.name, parentId: link.parentId, grouping: link.grouping, on: 0 };
    set.on += 1;
    sets.set(key, set);
  }
  return [...sets.values()].flatMap(({ name, parentId, grouping, on }) => {
    const check = board.results[parentId].checks.find((item) => item.label === grouping);
    return check && on >= 2 ? [{ name, check }] : [];
  });
}
