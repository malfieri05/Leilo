"use client";

import { usePathname } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { DirectLogo } from "@/components/direct-logo";
import { DsdLogo } from "@/components/dsd-logo";
import { KeheLogo } from "@/components/kehe-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { NavIcon } from "@/components/nav-icon";
import { navIconForPath } from "@/lib/nav";
import { pageMetaFor, type PageMeta } from "@/lib/page-meta";
import { salesOverviewMarkClass, salesOverviewMarkClassOnDark } from "@/lib/sales-channel-theme";

type SalesChannelMark = "direct" | "kehe" | "dsd" | "unfi";

function salesChannelMark(pathname: string): SalesChannelMark | null {
  if (pathname === "/sales/direct" || pathname.startsWith("/sales/direct/")) return "direct";
  if (pathname === "/sales/kehe" || pathname.startsWith("/sales/kehe/")) return "kehe";
  if (pathname === "/sales/dsd" || pathname.startsWith("/sales/dsd/")) return "dsd";
  if (pathname === "/sales/unfi" || pathname.startsWith("/sales/unfi/")) return "unfi";
  return null;
}

export function PlatformTitle({ onDark = false }: { onDark?: boolean }) {
  const pathname = usePathname();
  const mark = salesChannelMark(pathname);
  return <TitleRow meta={pageMetaFor(pathname)} icon={navIconForPath(pathname)} onDark={onDark} mark={mark} />;
}

function TitleRow({
  meta,
  icon,
  onDark,
  mark,
}: {
  meta: PageMeta;
  icon: ReturnType<typeof navIconForPath>;
  onDark: boolean;
  mark: SalesChannelMark | null;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {mark === "direct" ? (
        <DirectLogo className="h-10 w-10" />
      ) : mark === "kehe" ? (
        <KeheLogo className="h-10 w-10" />
      ) : mark === "dsd" ? (
        <DsdLogo className="h-10" />
      ) : mark === "unfi" ? (
        <UnfiLogo className="h-10 w-10" />
      ) : icon ? (
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${
            icon === "sales"
              ? onDark
                ? salesOverviewMarkClassOnDark
                : salesOverviewMarkClass
              : onDark
                ? "bg-white/10 text-lime"
                : "bg-heading/[0.06] text-heading"
          }`}
          aria-hidden
        >
          <NavIcon id={icon} className="h-[18px] w-[18px]" />
        </span>
      ) : null}
      <h1
        className={`font-display text-[2.25rem] leading-[1.05] tracking-tight md:text-[3rem] ${
          onDark ? "text-on-chrome" : "text-heading"
        }`}
      >
        {meta.title}
      </h1>
      {meta.description ? (
        <InfoTip text={meta.description} title={meta.infoTitle} onDark={onDark} />
      ) : null}
    </div>
  );
}