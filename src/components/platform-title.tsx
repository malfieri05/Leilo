"use client";

import { usePathname } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { usePageNote } from "@/components/page-note";
import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { NavIcon } from "@/components/nav-icon";
import { BookmarkStar } from "@/components/bookmarks/bookmark-star";
import { navIconForPath } from "@/lib/nav";
import { pageMetaFor, type PageMeta } from "@/lib/page-meta";
import { salesOverviewMarkClass } from "@/lib/sales-channel-theme";

type SalesChannelMark = "direct" | "kehe" | "dsd" | "unfi";

function salesChannelMark(pathname: string): SalesChannelMark | null {
  if (pathname === "/sales/direct" || pathname.startsWith("/sales/direct/")) return "direct";
  if (pathname === "/sales/kehe" || pathname.startsWith("/sales/kehe/")) return "kehe";
  if (pathname === "/sales/dsd" || pathname.startsWith("/sales/dsd/")) return "dsd";
  if (pathname === "/sales/unfi" || pathname.startsWith("/sales/unfi/")) return "unfi";
  return null;
}

export function PlatformTitle({ title }: { title?: string }) {
  const pathname = usePathname();
  const mark = salesChannelMark(pathname);
  return <TitleRow meta={pageMetaFor(pathname)} title={title} icon={navIconForPath(pathname)} mark={mark} />;
}

function TitleRow({
  meta,
  title,
  icon,
  mark,
}: {
  meta: PageMeta;
  title?: string;
  icon: ReturnType<typeof navIconForPath>;
  mark: SalesChannelMark | null;
}) {
  const note = usePageNote();
  return (
    <div className="flex min-h-8 min-w-0 max-w-full items-center gap-2.5">
      {mark === "direct" ? (
        <DirectLogo className="h-8 w-8" />
      ) : mark === "kehe" ? (
        <KeheLogo className="h-8 w-8" />
      ) : mark === "dsd" ? (
        <DsdLogo className="h-8" />
      ) : mark === "unfi" ? (
        <UnfiLogo className="h-8 w-8" />
      ) : icon ? (
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
            icon === "sales" ? salesOverviewMarkClass : "bg-heading/[0.06] text-heading"
          }`}
          aria-hidden
        >
          <NavIcon id={icon} className="h-[18px] w-[18px]" />
        </span>
      ) : null}
      <h1 className="min-w-0 font-display text-[1.625rem] leading-[1.15] tracking-tight text-heading md:text-[1.75rem]">
        {title ?? meta.title}
      </h1>
      {meta.description && !title ? (
        <InfoTip text={meta.description} title={meta.infoTitle} ariaLabel={`About ${meta.title}`}>
          {note}
        </InfoTip>
      ) : null}
      <BookmarkStar title={title ?? meta.title} />
    </div>
  );
}