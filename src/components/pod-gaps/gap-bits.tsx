import { formatDay } from "@/components/directory/format";
import { flavorColor } from "@/lib/flavor-color";
import { kindLabel, lostLabel, type FlavorKind, type KindNote, type LostPod } from "@/lib/pod-gaps/model";

export function FlavorDot({ flavor }: { flavor: string | null }) {
  return (
    <span
      aria-hidden
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: (flavor && flavorColor(flavor)) || "var(--flavor-other)" }}
    />
  );
}

const Dash = () => <span className="text-muted">—</span>;

/** Missing can flavors, then Kava powder flavors, each under its product type. */
export function MissingList({ missing, unknown }: { missing: Record<FlavorKind, string[]>; unknown: FlavorKind[] }) {
  const groups = (["can", "powder"] as const).filter((kind) => missing[kind].length || unknown.includes(kind));
  if (!groups.length) return <Dash />;
  return (
    <span className="flex flex-col gap-1">
      {groups.map((kind) => (
        <span key={kind} className="flex flex-col gap-0.5">
          <span className="text-[11px] uppercase tracking-[0.08em] text-muted">{kindLabel(kind)}</span>
          {missing[kind].length ? (
            missing[kind].map((flavor) => (
              <span key={flavor} className="flex items-center gap-1.5 whitespace-nowrap">
                <FlavorDot flavor={flavor} />
                {flavor}
              </span>
            ))
          ) : (
            <span className="text-muted">Flavors not reported</span>
          )}
        </span>
      ))}
    </span>
  );
}

/** Product opportunities, each with why it was flagged. A type that is not a fit (Show all never-ordered types) is muted. */
export function OpportunityList({ notes }: { notes: KindNote[] }) {
  if (!notes.length) return <Dash />;
  return (
    <span className="flex flex-col gap-1">
      {notes.map((note) => (
        <span key={note.kind} className={`flex min-w-[10.5rem] flex-col ${note.fit ? "" : "text-muted"}`}>
          <span className="whitespace-nowrap">{kindLabel(note.kind)}</span>
          <span className="text-xs text-muted">{note.reason}</span>
        </span>
      ))}
    </span>
  );
}

export function LostList({ lost }: { lost: LostPod[] }) {
  if (!lost.length) return <Dash />;
  return (
    <span className="flex flex-col gap-1">
      {lost.map((pod) => (
        <span key={`${pod.kind}-${pod.flavor ?? ""}`} className="flex items-start gap-1.5">
          <span className="mt-1.5">
            <FlavorDot flavor={pod.flavor} />
          </span>
          <span className="flex min-w-[9.5rem] flex-col">
            <span>{lostLabel(pod)}</span>
            <span className="text-xs text-muted">Last {formatDay(pod.last)}</span>
          </span>
        </span>
      ))}
    </span>
  );
}
