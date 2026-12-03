import Link from "next/link";

export function ChartEmpty({
  message = "No data in this period to chart.",
  hint,
  showSourcesLink = false,
}: {
  message?: string;
  hint?: string;
  showSourcesLink?: boolean;
}) {
  return (
    <div className="flex min-h-[12rem] flex-col items-center justify-center rounded-xl border border-dashed border-line/90 bg-cream/40 px-4 py-8 text-center">
      <p className="text-sm text-muted">{message}</p>
      {hint ? <p className="mt-2 max-w-md text-xs leading-relaxed text-muted">{hint}</p> : null}
      {showSourcesLink ? (
        <p className="mt-3 text-xs">
          <Link href="/sources" className="font-semibold text-heading underline underline-offset-2">
            Data Sources
          </Link>
          <span className="text-muted"> — sync HubSpot for sales charts.</span>
        </p>
      ) : null}
    </div>
  );
}