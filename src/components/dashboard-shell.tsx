"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AskChat } from "@/components/ask-chat";
import { NavIcon, type NavIconId } from "@/components/nav-icon";
import { DsdLogo } from "@/components/dsd-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { PlatformTitle } from "@/components/platform-title";
import { ProfileMenu } from "@/components/profile-menu";
import { salesTabHref } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import { adminNav, salesNavGroup, showWipNav, visiblePrimaryNav, wipNav } from "@/lib/nav";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";
import type { SessionUser } from "@/lib/auth/types";
import { firstNameFromSession } from "@/lib/auth/user-display";

const STORAGE_KEY = "leilo-sidebar-collapsed";
const EXPANDED_WIDTH = "13.5rem";
const COLLAPSED_WIDTH = "4.25rem";
const SIDEBAR_LOGO_SRC = "/LeiloW1.png";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/sales") return pathname === "/sales";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function salesSectionActive(pathname: string) {
  return pathname === "/sales" || pathname.startsWith("/sales/");
}

function SidebarToggle({
  collapsed,
  onToggle,
  className = "",
  label = "Toggle sidebar",
  tone = "dark",
}: {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
  label?: string;
  tone?: "dark" | "light";
}) {
  const toneClass =
    tone === "light"
      ? "text-muted hover:bg-sand hover:text-heading focus-visible:outline-sky"
      : "text-on-chrome/80 hover:bg-white/10 hover:text-on-chrome focus-visible:outline-lime";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${toneClass} ${className}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[18px] w-[18px]">
        <rect x="3" y="4" width="14" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M7.5 4v12" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </button>
  );
}

const salesChildChannel: Record<string, Exclude<ChannelKey, "all">> = {
  "/sales/direct": "direct",
  "/sales/kehe": "kehe",
  "/sales/dsd": "dsd",
  "/sales/unfi": "unfi",
};

/** Channel hues light enough to read on the dark sidebar. */
const salesChildMarkClass: Record<Exclude<ChannelKey, "all">, string> = {
  direct: "text-sky",
  kehe: "text-[#f5c061]",
  dsd: "text-mint",
  unfi: "text-[#c5ced6]",
};

function NavGlyph({
  icon,
  mark,
  markClassName,
  markImage,
  collapsed,
}: {
  icon?: NavIconId;
  mark?: string;
  markClassName?: string;
  markImage?: string;
  collapsed: boolean;
}) {
  if (markImage === "/UNFI-U.png") {
    return <UnfiLogo className={collapsed ? "h-[18px] w-[18px]" : "h-4 w-4"} />;
  }
  if (markImage === "/DSD%20logo.png") {
    return <DsdLogo className={collapsed ? "h-[18px]" : "h-4"} />;
  }
  if (markImage) {
    return (
      <img src={markImage} alt="" className={`shrink-0 object-contain ${collapsed ? "h-[18px] w-[18px]" : "h-4 w-4"}`} />
    );
  }
  if (mark) {
    return (
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center font-medium leading-none ${markClassName ?? ""} ${
          collapsed ? "h-[18px] w-[18px] text-base" : "h-4 w-4 text-[0.95rem]"
        }`}
      >
        {mark}
      </span>
    );
  }
  return <NavIcon id={icon ?? "sales"} className={collapsed ? "h-[18px] w-[18px]" : "h-4 w-4 shrink-0 opacity-90"} />;
}

function NavLink({
  href,
  label,
  icon,
  mark,
  markClassName,
  markImage,
  active,
  collapsed,
  onNavigate,
  activeClassName,
  warmOnHover = false,
}: {
  href: string;
  label: string;
  icon?: NavIconId;
  mark?: string;
  markClassName?: string;
  markImage?: string;
  active: boolean;
  collapsed: boolean;
  onNavigate: () => void;
  activeClassName?: string;
  /** Prefetch this sales route on pointer enter instead of when the link is on screen. */
  warmOnHover?: boolean;
}) {
  const router = useRouter();
  const warm = warmOnHover
    ? {
        prefetch: false as const,
        onPointerEnter: () => router.prefetch(href),
        onFocus: () => router.prefetch(href),
      }
    : {};
  const shared = active
    ? (activeClassName ?? "bg-white/10 text-lime")
    : "text-on-chrome/85 hover:bg-white/5 hover:text-on-chrome";
  const glyph = (
    <NavGlyph icon={icon} mark={mark} markClassName={markClassName} markImage={markImage} collapsed={collapsed} />
  );

  if (collapsed) {
    return (
      <Link
        href={href}
        onClick={onNavigate}
        title={label}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={`flex h-10 w-10 items-center justify-center rounded-[10px] transition-colors ${shared}`}
        {...warm}
      >
        {glyph}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-xs font-semibold uppercase leading-snug tracking-[0.06em] transition-colors ${shared}`}
      aria-current={active ? "page" : undefined}
      {...warm}
    >
      {glyph}
      <span className="min-w-0 leading-snug">{label}</span>
    </Link>
  );
}

function salesChildMark(href: string) {
  const channel = salesChildChannel[href];
  if (!channel) return null;
  return {
    symbol: channelAccent(channel).symbol,
    className: salesChildMarkClass[channel],
    image:
      channel === "direct"
        ? "/Direct%20LOGO.png"
        : channel === "kehe"
          ? "/KeHE.png"
          : channel === "dsd"
            ? "/DSD%20logo.png"
            : channel === "unfi"
              ? "/UNFI-U.png"
              : undefined,
  };
}

function SalesNavGroup(props: {
  pathname: string;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  return (
    <Suspense fallback={<SalesNavLinks {...props} search="" />}>
      <SalesNavGroupLive {...props} />
    </Suspense>
  );
}

function SalesNavGroupLive(props: {
  pathname: string;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const search = useSearchParams().toString();
  return <SalesNavLinks {...props} search={search} />;
}

function SalesNavLinks({
  pathname,
  collapsed,
  open,
  onToggle,
  onNavigate,
  search,
}: {
  pathname: string;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  search: string;
}) {
  const router = useRouter();
  const parentActive = pathname === salesNavGroup.href;
  const hrefFor = (channel: ChannelKey) => salesTabHref(pathname, search, channel);

  if (collapsed) {
    return (
      <>
        <NavLink
          href={hrefFor("all")}
          label={salesNavGroup.label}
          icon={salesNavGroup.icon}
          active={parentActive}
          collapsed
          onNavigate={onNavigate}
          activeClassName="bg-white/10 text-purple"
          warmOnHover
        />
        {salesNavGroup.children.map((item) => {
          const mark = salesChildMark(item.href);
          return (
            <NavLink
              key={item.href}
              href={hrefFor(salesChildChannel[item.href])}
              label={item.label}
              mark={mark?.symbol}
              markClassName={mark?.className}
              markImage={mark?.image}
              active={isActive(pathname, item.href)}
              collapsed
              onNavigate={onNavigate}
              warmOnHover
            />
          );
        })}
      </>
    );
  }

  return (
    <div>
      <div className={`flex items-center rounded-[10px] ${parentActive ? "bg-white/10" : ""}`}>
        <Link
          href={hrefFor("all")}
          prefetch={false}
          onPointerEnter={() => router.prefetch(hrefFor("all"))}
          onFocus={() => router.prefetch(hrefFor("all"))}
          onClick={onNavigate}
          aria-current={parentActive ? "page" : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-xs font-semibold uppercase leading-snug tracking-[0.06em] transition-colors ${
            parentActive ? "text-purple" : "text-on-chrome/85 hover:bg-white/5 hover:text-on-chrome"
          }`}
        >
          <NavIcon
            id={salesNavGroup.icon}
            className={`h-4 w-4 shrink-0 opacity-90 ${parentActive ? "text-purple" : ""}`}
          />
          <span className="min-w-0 leading-snug">{salesNavGroup.label}</span>
        </Link>
        <button
          type="button"
          className={`mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] transition-colors ${
            parentActive ? "text-purple hover:bg-white/10" : "text-on-chrome/70 hover:bg-white/5 hover:text-on-chrome"
          }`}
          aria-expanded={open}
          aria-controls="sales-nav"
          aria-label={open ? "Collapse Sales Overview" : "Expand Sales Overview"}
          onClick={onToggle}
        >
          <svg
            viewBox="0 0 20 20"
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}
          >
            <path
              d="M5 8l5 5 5-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div
        id="sales-nav"
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <div className="flex flex-col gap-1 pt-1 pl-2">
            {salesNavGroup.children.map((item) => {
              const mark = salesChildMark(item.href);
              return (
                <NavLink
                  key={item.href}
                  href={hrefFor(salesChildChannel[item.href])}
                  label={item.label}
                  mark={mark?.symbol}
                  markClassName={mark?.className}
                  markImage={mark?.image}
                  active={isActive(pathname, item.href)}
                  collapsed={false}
                  onNavigate={onNavigate}
                  warmOnHover
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);
  const isAdmin = user?.role === "admin";
  const workspaceItems = isAdmin ? adminNav : [];
  const workspaceActive = workspaceItems.some((item) => isActive(pathname, item.href));
  const salesActive = salesSectionActive(pathname);
  const wipItems = showWipNav() ? wipNav : [];
  const wipActive = wipItems.some((item) => isActive(pathname, item.href));
  const [workspaceOpen, setWorkspaceOpen] = useState(workspaceActive);
  const [salesOpen, setSalesOpen] = useState(salesActive);
  const [wipOpen, setWipOpen] = useState(wipActive);

  useEffect(() => {
    if (salesActive) setSalesOpen(true);
  }, [salesActive]);

  useEffect(() => {
    if (wipActive) setWipOpen(true);
  }, [wipActive]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const desktopCollapsed = ready && collapsed;
  const sidebarWidth = desktopCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;

  return (
    <div
      className="h-dvh overflow-hidden bg-canvas text-ink"
      suppressHydrationWarning
      style={{ "--sidebar-width": sidebarWidth } as React.CSSProperties}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-lime focus:px-3 focus:py-2 focus:text-lagoon-deep"
      >
        Skip to content
      </a>

      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-[55] bg-lagoon-deep/40 md:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside
        className={`ark-chrome-nav bg-slate-deep fixed inset-y-0 left-0 z-40 flex w-[var(--sidebar-width)] flex-col overflow-hidden text-on-chrome transition-[width,transform] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] max-md:z-[60] md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Main navigation"
        data-collapsed={desktopCollapsed ? "true" : "false"}
        suppressHydrationWarning
      >
        <div
          className={`shrink-0 border-b border-white/10 transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            desktopCollapsed ? "px-2 py-4" : "px-5 py-5"
          }`}
        >
          {desktopCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <img
                src={SIDEBAR_LOGO_SRC}
                alt="Leilo"
                title="Leilo Sales HQ"
                className="h-[2.275rem] w-auto max-w-[3.575rem] object-contain"
                width={57}
                height={36}
              />
              <SidebarToggle collapsed={desktopCollapsed} onToggle={toggleCollapsed} className="hidden md:flex" />
            </div>
          ) : (
            <div className="relative w-full">
              <SidebarToggle
                collapsed={desktopCollapsed}
                onToggle={toggleCollapsed}
                className="absolute top-0 right-0 hidden md:flex"
              />
              <div className="flex flex-col items-center px-6 text-center">
                <img
                  src={SIDEBAR_LOGO_SRC}
                  alt="Leilo"
                  className="h-[4.9725rem] w-auto max-w-[19.89rem] object-contain"
                  width={319}
                  height={79}
                />
              </div>
            </div>
          )}
        </div>

        <nav
          id="primary-nav"
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            desktopCollapsed ? "flex flex-col items-center gap-1 px-2 py-3" : "p-3"
          }`}
          aria-label="Primary"
        >
          <div className={desktopCollapsed ? "flex flex-col items-center gap-1" : "flex flex-col gap-1"}>
            <SalesNavGroup
              pathname={pathname}
              collapsed={desktopCollapsed}
              open={salesOpen}
              onToggle={() => setSalesOpen((current) => !current)}
              onNavigate={() => setMobileOpen(false)}
            />
            {visiblePrimaryNav().map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={item.icon}
                active={isActive(pathname, item.href)}
                collapsed={desktopCollapsed}
                onNavigate={() => setMobileOpen(false)}
              />
            ))}
          </div>

          {wipItems.length > 0 && desktopCollapsed ? (
            <>
              <div className="my-2 h-px w-8 bg-white/25" role="separator" />
              <div className="flex flex-col items-center gap-1">
                {wipItems.map((item) => (
                  <NavLink
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    icon={item.icon}
                    active={isActive(pathname, item.href)}
                    collapsed
                    onNavigate={() => setMobileOpen(false)}
                  />
                ))}
              </div>
            </>
          ) : wipItems.length > 0 ? (
            <div className="mt-1">
              <button
                type="button"
                className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-[0.08em] transition-colors ${
                  wipActive ? "text-lime" : "text-on-chrome/70 hover:bg-white/5 hover:text-on-chrome"
                }`}
                aria-expanded={wipOpen}
                aria-controls="wip-nav"
                onClick={() => setWipOpen((current) => !current)}
              >
                Not in V.1
                <svg
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out ${wipOpen ? "rotate-180" : ""}`}
                >
                  <path
                    d="M5 8l5 5 5-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <div
                id="wip-nav"
                className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                  wipOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                }`}
              >
                <div className="overflow-hidden">
                  <div className="flex flex-col gap-1 pt-1 pl-2">
                    {wipItems.map((item) => (
                      <NavLink
                        key={item.href}
                        href={item.href}
                        label={item.label}
                        icon={item.icon}
                        active={isActive(pathname, item.href)}
                        collapsed={false}
                        onNavigate={() => setMobileOpen(false)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {isAdmin && desktopCollapsed ? (
            <>
              <div className="my-2 h-px w-8 bg-white/25" role="separator" />
              <div className="flex flex-col items-center gap-1">
                {workspaceItems.map((item) => (
                  <NavLink
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    icon={item.icon}
                    active={isActive(pathname, item.href)}
                    collapsed
                    onNavigate={() => setMobileOpen(false)}
                  />
                ))}
              </div>
            </>
          ) : isAdmin ? (
            <>
              <div className="mx-2 my-3 h-px bg-white/25" role="separator" />

              <div>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-[0.08em] transition-colors ${
                    workspaceActive ? "text-lime" : "text-on-chrome/70 hover:bg-white/5 hover:text-on-chrome"
                  }`}
                  aria-expanded={workspaceOpen}
                  aria-controls="workspace-nav"
                  onClick={() => setWorkspaceOpen((current) => !current)}
                >
                  Admin
                  <svg
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out ${
                      workspaceOpen ? "rotate-180" : ""
                    }`}
                  >
                    <path
                      d="M5 8l5 5 5-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <div
                  id="workspace-nav"
                  className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                    workspaceOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="flex flex-col gap-1 pt-1 pl-2">
                      {workspaceItems.map((item) => (
                        <NavLink
                          key={item.href}
                          href={item.href}
                          label={item.label}
                          icon={item.icon}
                          active={isActive(pathname, item.href)}
                          collapsed={false}
                          onNavigate={() => setMobileOpen(false)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </nav>
      </aside>

      <div className="h-full min-h-0 overflow-y-auto overscroll-none bg-canvas transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] md:pl-[var(--sidebar-width)]">
        <header className="ark-platform-header sticky top-0 z-50 flex h-16 items-center justify-between border-b border-white/10 bg-slate-deep px-4 text-on-chrome md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="rounded-[10px] border border-white/20 px-2.5 py-1.5 text-sm text-on-chrome/90 transition-colors hover:bg-white/10 hover:text-on-chrome md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="primary-nav"
            >
              Menu
            </button>
            <Suspense fallback={<span className="inline-block h-7 w-36 animate-pulse rounded-md bg-white/10" />}>
              <PlatformTitle onDark />
            </Suspense>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {user ? (
              <p className="whitespace-nowrap text-sm text-on-chrome/85 max-md:hidden">
                Hi, {firstNameFromSession(user.name, user.email)}!
              </p>
            ) : null}
            <ProfileMenu user={user} />
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-[var(--app-measure)] px-4 py-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
      {showWipNav() ? <AskChat /> : null}
    </div>
  );
}