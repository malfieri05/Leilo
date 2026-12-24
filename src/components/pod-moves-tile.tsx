import { Tile } from "@/components/directory/directory-ui";
import { formatCount } from "@/components/directory/format";

/** PODs gained and lost in a period. Only the net number has a color: green when positive, red when negative. */
export function PodMovesTile({
  label,
  gained,
  lost,
  periodLabel,
  info,
}: {
  label: string;
  gained: number;
  lost: number;
  periodLabel: string;
  info?: string;
}) {
  const net = gained - lost;
  const tone = net > 0 ? "font-semibold text-up" : net < 0 ? "font-semibold text-hibiscus" : "";
  return (
    <Tile
      label={label}
      info={info}
      value={
        <span className="whitespace-nowrap">
          +{formatCount(gained)} <span className="text-muted">/</span> −{formatCount(lost)}
        </span>
      }
      detail={
        <>
          Gained / lost in {periodLabel}, net{" "}
          <span className={`whitespace-nowrap ${tone}`}>
            {net > 0 ? "+" : net < 0 ? "−" : ""}
            {formatCount(Math.abs(net))}
          </span>
        </>
      }
    />
  );
}
