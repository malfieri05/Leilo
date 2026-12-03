/** Lightweight skeleton for chart wells — no fabricated values. */

export function ChartLoading({ bars = 8 }: { bars?: number }) {
  return (
    <div className="animate-pulse motion-reduce:animate-none" aria-hidden data-testid="chart-loading">
      <div className="mb-4 flex gap-3">
        <div className="h-14 flex-1 rounded-lg bg-heading/[0.06]" />
        <div className="h-14 flex-1 rounded-lg bg-heading/[0.06]" />
        <div className="h-14 flex-1 rounded-lg bg-heading/[0.06]" />
      </div>
      <div className="flex h-[200px] items-end gap-2 px-2">
        {Array.from({ length: bars }).map((_, index) => (
          <div
            key={index}
            className="flex-1 rounded-t-md bg-heading/[0.08]"
            style={{ height: `${40 + ((index * 17) % 55)}%` }}
          />
        ))}
      </div>
    </div>
  );
}