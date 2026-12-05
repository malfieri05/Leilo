"use client";

import { usePathname } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { NavIcon } from "@/components/nav-icon";
import { navIconForPath } from "@/lib/nav";
import { pageMetaFor, type PageMeta } from "@/lib/page-meta";

export function PlatformTitle({ onDark = false }: { onDark?: boolean }) {
  const pathname = usePathname();
  return <TitleRow meta={pageMetaFor(pathname)} icon={navIconForPath(pathname)} onDark={onDark} />;
}

function TitleRow({
  meta,
  icon,
  onDark,
}: {
  meta: PageMeta;
  icon: ReturnType<typeof navIconForPath>;
  onDark: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {icon ? (
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
            onDark ? "bg-white/10 text-lime" : "bg-heading/[0.06] text-heading"
          }`}
          aria-hidden
        >
          <NavIcon id={icon} className="h-[18px] w-[18px]" />
        </span>
      ) : null}
      <h1
        className={`truncate font-display text-xl tracking-tight md:text-2xl ${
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