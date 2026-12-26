"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  addSectionAction,
  orderSectionsAction,
  saveGoalPrefsAction,
  saveSectionAction,
  shelveGoalAction,
  shelveSectionAction,
  undoGoalAction,
  type GoalActionResult,
} from "@/app/(dashboard)/goals/actions";
import { ChangeLog, EntryHistory, GoalDetails, type MetricChoices } from "@/components/goals/goal-details";
import { GoalEditList } from "@/components/goals/goal-edit-list";
import { ConfirmButton, DragHandle, GoalDialog, GoalEditorProvider, InlineText, useGoalEditor, type Dragged } from "@/components/goals/goal-editing";
import { CardChecks, Checklist, KpiTiles, NumberTable, PlanChecks, type Frame, type GoalItem } from "@/components/goals/goal-tables";
import { QuartersTable } from "@/components/goals/quarters-table";
import { ChannelRetention, DirectRetention, QuarterlyRetention, RetentionPace } from "@/components/goals/retention-panels";
import { HeaderToast, type HeaderToastState } from "@/components/header-toast";
import { PageHead } from "@/components/page-head";
import { SlideToggle } from "@/components/slide-toggle";
import { TableCsv } from "@/components/table-csv";
import type { GoalResult } from "@/lib/goals/evaluate";
import { movedBefore } from "@/lib/goals/edit";
import { isGoalView, GOAL_VIEWS, GOAL_VIEW_LABELS, type GoalPlan, type GoalSection, type GoalView } from "@/lib/goals/model";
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
  /** Only sent to people who may edit. */
  choices: MetricChoices | null;
};

/** Everything a section needs to draw itself. */
type Board = GoalsData & { frame: Frame; isOpen: (id: string) => boolean; toggle: (id: string) => void };

export function GoalsBoard(props: GoalsData) {
  const [view, setView] = useState(props.view);
  // A bookmark to another view changes only the address, so follow it when it changes.
  const asked = useSearchParams().get("view");
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    setView(isGoalView(asked) ? asked : props.view);
  }
  const [closed, setClosed] = useState(() => new Set(props.closed));
  const saving = useRef(0);
  const canEdit = props.choices != null;
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [details, setDetails] = useState<{ goalId: string; sectionId: string | null } | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [changes, setChanges] = useState(0);
  const [toast, setToast] = useState<HeaderToastState>(null);
  const [busy, startTransition] = useTransition();
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const editor = useMemo(() => {
    const run = (action: () => Promise<GoalActionResult>, undoable = true) =>
      new Promise<boolean>((resolve) => {
        startTransition(async () => {
          const result = await action().catch((): GoalActionResult => ({ ok: false, message: "That did not save. Check your connection and try again." }));
          setChanges((count) => count + 1);
          if (!result.ok || result.message !== "No change.") {
            setToast({
              message: result.message,
              ...(result.ok && undoable && result.logId ? { actionLabel: "Undo", onAction: () => void run(() => undoGoalAction(result.logId), false) } : {}),
            });
          }
          resolve(result.ok);
        });
      });
    return {
      canEdit,
      editing: canEdit && mode === "edit",
      run: (action: () => Promise<GoalActionResult>) => run(action),
      undo: () => run(() => undoGoalAction(), false),
      openGoal: (goalId: string, sectionId: string | null) => setDetails({ goalId, sectionId }),
      openHistory: setHistoryOf,
    };
  }, [canEdit, mode]);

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
  const goalOf = (id: string | undefined | null) => props.plan.goals.find((goal) => goal.id === id);
  const detail = goalOf(details?.goalId);
  const history = goalOf(historyOf);
  return (
    <GoalEditorProvider value={{ ...editor, busy, dragged, setDragged }}>
      <PageHead>
        {canEdit ? (
          <SlideToggle
            label="Edit mode"
            size="compact"
            value={mode}
            onChange={setMode}
            options={[
              { id: "view", label: "View" },
              { id: "edit", label: "Edit" },
            ]}
          />
        ) : null}
        <SlideToggle label="Goals view" size="compact" value={view} onChange={choose} options={GOAL_VIEWS.map((id) => ({ id, label: GOAL_VIEW_LABELS[id] }))} />
      </PageHead>
      {editor.editing ? (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span>Changes save when you leave a box. Drag the dots to reorder, or to move a goal to another section.</span>
          <button type="button" className="font-semibold text-link hover:underline disabled:opacity-40" disabled={busy} onClick={() => void editor.undo()}>
            Undo my last change
          </button>
          <button type="button" className="font-semibold text-link hover:underline" onClick={() => setShowLog(true)}>
            All changes
          </button>
          <span role="status">{busy ? "Saving" : ""}</span>
        </div>
      ) : null}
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
      {editor.editing ? (
        <>
          <AddSection view={view} parentId={null} />
          <Shelf board={board} />
        </>
      ) : null}
      {detail && props.choices ? (
        <GoalDetails key={detail.id} goal={detail} result={props.results[detail.id]} sectionId={details!.sectionId} plan={props.plan} choices={props.choices} frame={board.frame} today={props.today} onClose={() => setDetails(null)} />
      ) : null}
      {history ? (
        <GoalDialog title={history.name} onClose={() => setHistoryOf(null)}>
          <EntryHistory goal={history} plan={props.plan} today={props.today} />
        </GoalDialog>
      ) : null}
      {showLog ? <ChangeLog stamp={changes} onClose={() => setShowLog(false)} /> : null}
      <HeaderToast toast={toast} onDismiss={() => setToast(null)} />
    </GoalEditorProvider>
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
  const { editing } = useGoalEditor();
  // Everything is open while editing.
  const open = editing || board.isOpen(section.id);
  if (section.layout === "kpi" && editing) {
    return (
      <section className="w-full" aria-label={section.title}>
        <div className="ark-surface ark-surface-flat @container max-w-[44rem] px-4 py-3">
          <EditHeading section={section} board={board} />
          <GoalEditList section={section} items={own} frame={board.frame} />
        </div>
      </section>
    );
  }
  if (section.layout === "kpi") {
    return (
      <section className="w-full" aria-label={section.title}>
        <KpiTiles items={own} frame={board.frame} />
        {section.note ? <p className="mt-1.5 text-xs text-warm">{section.note}</p> : null}
      </section>
    );
  }
  // In edit mode a section always shows its own list, so goals can be added or dropped there.
  const cards = [...(own.length || editing || !children.length || section.layout !== "auto" ? [section] : []), ...children];
  // Three columns on a 27" screen, two on a laptop. The retention tables need the most room.
  const width = `clamp(${cards.some((card) => card.layout !== "auto") ? 38 : 31}rem, 26vw, 44rem)`;
  // No more columns than the tallest card fills, so a long card beside short ones leaves no empty column.
  const heights = cards.map((card) => cardHeight(card, board));
  const columns = Math.min(cards.length, Math.round(heights.reduce((sum, height) => sum + height, 0) / Math.max(...heights)));
  const checks = [section, ...children].flatMap((card) => itemsIn(card, board)).filter((item) => item.goal.type === "checkbox");
  return (
    <section className="min-w-0 max-w-full" style={{ flex: open ? `${columns} 1 calc(${columns} * ${width})` : "1 1 100%" }}>
      <div className="mb-1.5 flex items-center gap-2 border-b border-line pb-1">
        {editing ? <EditHeading section={section} board={board} /> : <Collapse title={section.title} open={open} onClick={() => board.toggle(section.id)} heading="h2" />}
        {checks.length && !editing ? (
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
          {editing ? <AddSection view={section.view} parentId={section.id} /> : null}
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
  const { editing } = useGoalEditor();
  const open = !titled || board.isOpen(section.id);
  if (editing) {
    return (
      <div className={`@container mb-3 break-inside-avoid px-4 ${titled || items.length ? "ark-surface ark-surface-flat py-3" : "pb-1"}`}>
        {titled ? <EditHeading section={section} board={board} /> : null}
        {section.layout.startsWith("retention") ? <p className="text-xs text-muted">ARK works this panel out from orders. Goals added here show under it.</p> : null}
        <GoalEditList section={section} items={items} frame={board.frame} />
      </div>
    );
  }
  return (
    <div data-csv className="ark-surface ark-surface-flat @container mb-3 break-inside-avoid px-4 py-3">
      {titled || section.note || numbers.length ? (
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
          <PlanChecks items={numbers} />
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

/** A section's name, note and controls in edit mode. Sections are dragged among their own siblings. */
function EditHeading({ section, board }: { section: GoalSection; board: Board }) {
  const { run, busy, dragged, setDragged } = useGoalEditor();
  const [over, setOver] = useState(false);
  const siblings = board.plan.sections.filter((item) => item.view === section.view && item.parentId === section.parentId && !item.archived).map((item) => item.id);
  const accepts = dragged?.kind === "section" && dragged.parentId === section.parentId && dragged.id !== section.id;
  const step = (by: -1 | 1) => {
    const at = siblings.indexOf(section.id);
    if (busy || at + by < 0 || at + by >= siblings.length) return;
    const order = [...siblings];
    [order[at], order[at + by]] = [order[at + by], order[at]];
    void run(() => orderSectionsAction(order, section.id));
  };
  const goals = itemsIn(section, board).length;
  return (
    <div
      data-drag-row
      className={`mb-1.5 flex w-full flex-wrap items-center gap-2 rounded ${accepts && over ? "outline-2 outline-sky" : ""}`}
      onDragOver={(event) => {
        if (!accepts) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        if (!accepts || busy) return;
        event.preventDefault();
        const from = siblings.indexOf(dragged.id);
        const to = siblings.indexOf(section.id);
        // Dropped on a later section it goes after it, on an earlier one before it.
        const order = movedBefore(siblings, dragged.id, from < to ? (siblings[to + 1] ?? null) : section.id);
        const { id } = dragged;
        setDragged(null);
        void run(() => orderSectionsAction(order, id));
      }}
    >
      <DragHandle label={`the ${section.title} section`} onStart={() => setDragged({ kind: "section", id: section.id, parentId: section.parentId })} onEnd={() => setDragged(null)} onStep={step} />
      <InlineText value={section.title} label={`Name of the ${section.title} section`} required className={`!w-auto min-w-32 flex-1 font-display font-semibold ${section.parentId ? "" : "!text-base"}`} onSave={(title) => run(() => saveSectionAction(section.id, { title }))} />
      <InlineText value={section.note} label={`Note on the ${section.title} section`} placeholder="Section note" className="!w-auto min-w-28 flex-1 !text-xs" onSave={(note) => run(() => saveSectionAction(section.id, { note }))} />
      {/* Dragging does not work on a touch screen. */}
      {([-1, 1] as const).map((by) => (
        <button key={by} type="button" className="hidden text-xs font-semibold text-muted hover:text-heading pointer-coarse:inline" aria-label={`Move the ${section.title} section ${by < 0 ? "up" : "down"}`} onClick={() => step(by)}>
          {by < 0 ? "Up" : "Down"}
        </button>
      ))}
      <button type="button" className="text-xs font-semibold text-muted hover:text-heading" onClick={() => void run(() => shelveSectionAction(section.id, "archived"))}>
        Archive
      </button>
      <ConfirmButton label="Delete" question={goals || !section.parentId ? "Delete it, and goals that show nowhere else?" : "Delete it?"} onConfirm={() => void run(() => shelveSectionAction(section.id, "deleted"))} />
    </div>
  );
}

function AddSection({ view, parentId }: { view: GoalView; parentId: string | null }) {
  const { run } = useGoalEditor();
  const [title, setTitle] = useState<string | null>(null);
  const label = parentId ? "Add subsection" : "Add section";
  if (title == null) {
    return (
      <button type="button" className={`text-xs font-semibold text-link hover:underline ${parentId ? "mb-3" : "mt-3"}`} onClick={() => setTitle("")}>
        + {label}
      </button>
    );
  }
  return (
    <form
      className={`flex max-w-md items-center gap-2 ${parentId ? "mb-3" : "mt-3"}`}
      onSubmit={async (event) => {
        event.preventDefault();
        if (title.trim() && (await run(() => addSectionAction(view, parentId, title)))) setTitle(null);
      }}
    >
      <input autoFocus aria-label="Name of the new section" placeholder="Section name" maxLength={100} className="field !min-h-0 flex-1 !py-1 text-sm" value={title} onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" className="btn btn-primary btn-sm">Add</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTitle(null)}>Cancel</button>
    </form>
  );
}

/** Archived sections of this view, and archived goals of every view. */
function Shelf({ board }: { board: Board }) {
  const { run } = useGoalEditor();
  const sections = board.plan.sections.filter((section) => section.archived && section.view === board.view);
  const goals = board.plan.goals.filter((goal) => goal.archived);
  if (!sections.length && !goals.length) return null;
  const row = (id: string, name: ReactNode, restore: () => Promise<GoalActionResult>, remove: () => Promise<GoalActionResult>) => (
    <li key={id} className="flex flex-wrap items-center gap-3 border-t border-line py-1.5 text-sm first:border-t-0">
      <span className="min-w-0 flex-1 text-ink">{name}</span>
      <button type="button" className="text-xs font-semibold text-link hover:underline" onClick={() => void run(restore)}>Restore</button>
      <ConfirmButton label="Delete" question="Delete it?" onConfirm={() => void run(remove)} />
    </li>
  );
  return (
    <div className="ark-surface ark-surface-flat mt-3 max-w-[44rem] px-4 py-3">
      <h2 className="mb-1 font-display text-sm font-semibold text-heading">Archived</h2>
      <ul>
        {sections.map((section) => row(section.id, <>Section: {section.title}</>, () => shelveSectionAction(section.id, "active"), () => shelveSectionAction(section.id, "deleted")))}
        {goals.map((goal) => row(goal.id, goal.name, () => shelveGoalAction(goal.id, "active"), () => shelveGoalAction(goal.id, "deleted")))}
      </ul>
    </div>
  );
}
