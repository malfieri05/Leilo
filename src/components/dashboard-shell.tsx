"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AskChat } from "@/components/ask-chat";
import { BookmarksButton, BookmarksFlyout } from "@/components/bookmarks/bookmarks-nav";
import { NavIcon, type NavIconId } from "@/components/nav-icon";
import { DsdLogo } from "@/components/dsd-logo";
import { UnfiLogo } from "@/components/unfi-logo";
import { PageHead } from "@/components/page-head";
import { PageNoteProvider } from "@/components/page-note";
import { DashboardHeaderActions } from "@/components/dashboard-header-actions";
import { GlobalSearch } from "@/components/global-search";
import { ProfileMenu } from "@/components/profile-menu";
import { salesSiblingHrefs, salesTabHref } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import { salesNavGroup, sidebarFor, sidebarNav, type NavGroup } from "@/lib/nav";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";
import type { SessionUser } from "@/lib/auth/types";
import type { SyncStatus } from "@/lib/sync-status";
import { firstNameFromSession } from "@/lib/auth/user-display";

const STORAGE_KEY = "leilo-sidebar-collapsed";
const EXPANDED_WIDTH = "16.5rem";
const COLLAPSED_WIDTH = "4.25rem";
/** The sign-in page's lockup, with the tagline. The collapsed rail is too narrow to read it, so it shows the wordmark. */
const LOCKUP = { src: "/LeiloW2.webp", alt: "Leilo. Lay low. Let loose.", box: [25, 118, 441, 266] } as const;
const WORDMARK = { src: "/LeiloW1.webp", alt: "Leilo", box: [45, 151, 410, 198] } as const;

/**
 * The files are 500 px squares with empty space around the logo. This shows only `box` (x, y, width, height). They are
 * lossless WebP copies of the PNGs (same pixels, a quarter of the size); the PNGs stay for the login page.
 */
function SidebarLogo({ logo, width }: { logo: typeof LOCKUP | typeof WORDMARK; width: number }) {
  const [x, y, w, h] = logo.box;
  const scale = width / w;
  return (
    <span className="relative block shrink-0 overflow-hidden" style={{ width, height: h * scale }}>
      <img
        src={logo.src}
        alt={logo.alt}
        fetchPriority="high"
        width={500}
        height={500}
        className="absolute max-w-none"
        style={{ width: 500 * scale, height: 500 * scale, left: -x * scale, top: -y * scale }}
      />
    </span>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/sales") return pathname === "/sales";
  // Location pages open from the All Accounts directory, so All Accounts stays lit.
  if (href === "/accounts" && (pathname === "/locations" || pathname.startsWith("/locations/"))) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function salesSectionActive(pathname: string) {
  return pathname === "/sales" || pathname.startsWith("/sales/");
}

const NAV_GROUPS_KEY = "leilo-nav-groups";

/** The open or closed state of each sidebar dropdown, as last left. */
function readSavedGroups(): Record<string, boolean> | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(NAV_GROUPS_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    return Object.fromEntries(
      Object.entries(parsed).filter((pair): pair is [string, boolean] => typeof pair[1] === "boolean"),
    );
  } catch {
    return null;
  }
}

/** The dropdown that holds this page ("sales" for Sales Overview), if any. */
function activeNavGroup(pathname: string): string | null {
  if (salesSectionActive(pathname)) return "sales";
  for (const entry of sidebarNav) {
    if (entry.kind === "group" && entry.group.items.some((item) => isActive(pathname, item.href))) {
      return entry.group.id;
    }
  }
  return null;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`nav-icon transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}
    >
      <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A dropdown like Sales Overview: opens on its own pages, lights the current page, remembers open or closed. */
function NavGroupMenu({
  group,
  pathname,
  collapsed,
  open,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const links = (collapsedLinks: boolean) =>
    group.items.map((item) => (
      <NavLink
        key={item.href}
        href={item.href}
        label={item.label}
        icon={item.icon}
        active={isActive(pathname, item.href)}
        collapsed={collapsedLinks}
        bare={!collapsedLinks}
        onNavigate={onNavigate}
      />
    ));

  // The collapsed rail shows every page as an icon, so there is nothing to open.
  if (collapsed) return <>{links(true)}</>;

  const holdsPage = group.items.some((item) => isActive(pathname, item.href));
  const panelId = `${group.id}-nav`;
  return (
    <div>
      <button
        type="button"
        className="nav-item nav-group-label"
        data-active={holdsPage && !open ? "true" : "false"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span className="flex min-w-0 items-center gap-2">
          <NavIcon id={group.icon} className="nav-icon" />
          <span className="min-w-0 leading-snug">{group.label}</span>
        </span>
        <Chevron open={open} />
      </button>
      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="nav-guide mt-1 flex flex-col gap-1">{links(false)}</div>
        </div>
      </div>
    </div>
  );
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
      : "nav-toggle";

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
    return <UnfiLogo className="nav-icon" />;
  }
  if (markImage === "/DSD%20logo.png") {
    return <DsdLogo className="h-3.5" />;
  }
  if (markImage) {
    return (
      <img src={markImage} alt="" className="nav-icon object-contain" />
    );
  }
  if (mark) {
    return (
      <span
        aria-hidden
        className={`nav-glyph-mark flex shrink-0 items-center justify-center font-medium leading-none ${markClassName ?? ""} ${
          collapsed ? "h-[18px] w-[18px] text-base" : "h-4 w-4 text-[0.95rem]"
        }`}
      >
        {mark}
      </span>
    );
  }
  return <NavIcon id={icon ?? "sales"} className={`nav-icon ${collapsed ? "" : "opacity-90"}`} />;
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
  warmOnHover = false,
  bare = false,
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
  /** Prefetch this sales route on pointer enter instead of when the link is on screen. */
  warmOnHover?: boolean;
  /** Text only, for a page inside an open dropdown (the guide line shows where it belongs). */
  bare?: boolean;
}) {
  const router = useRouter();
  const warm = warmOnHover
    ? { prefetch: false as const, onPointerEnter: () => router.prefetch(href) }
    : {};
  const shared = active ? "nav-item-active" : "";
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
        className={`nav-item nav-item-icon ${shared}`}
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
      className={`nav-item ${shared}`}
      aria-current={active ? "page" : undefined}
      {...warm}
    >
      {bare ? null : glyph}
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

  useEffect(() => {
    const hrefs = salesSiblingHrefs(pathname, search);
    if (hrefs.length === 0) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      for (const href of hrefs) router.prefetch(href);
    };
    const idle = window.requestIdleCallback?.(run);
    const timer = idle == null ? window.setTimeout(run, 1) : null;
    return () => {
      cancelled = true;
      if (idle != null) window.cancelIdleCallback?.(idle);
      if (timer != null) window.clearTimeout(timer);
    };
  }, [pathname, router, search]);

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
      <button
        type="button"
        className="nav-item nav-group-label"
        data-active={salesSectionActive(pathname) && !open ? "true" : "false"}
        aria-expanded={open}
        aria-controls="sales-nav"
        onClick={onToggle}
      >
        <span className="flex min-w-0 items-center gap-2">
          <NavIcon id={salesNavGroup.icon} className="nav-icon" />
          <span className="min-w-0 leading-snug">{salesNavGroup.label}</span>
        </span>
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className={`nav-icon transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}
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
        id="sales-nav"
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="nav-guide mt-1 flex flex-col gap-1">
            <Link
              href={hrefFor("all")}
              prefetch={false}
              onPointerEnter={() => router.prefetch(hrefFor("all"))}
              onClick={onNavigate}
              aria-current={parentActive ? "page" : undefined}
              className={`nav-item ${parentActive ? "nav-item-active" : ""}`}
            >
              <span className="nav-dot" style={{ background: "#fbfaf7" }} aria-hidden />
              <span className="min-w-0 leading-snug">All Channels</span>
            </Link>
            {salesNavGroup.children.map((item) => {
              const channel = salesChildChannel[item.href];
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={hrefFor(channel)}
                  prefetch={false}
                  onPointerEnter={() => router.prefetch(hrefFor(channel))}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`nav-item ${active ? "nav-item-active" : ""}`}
                >
                  <span className="nav-dot" style={{ background: `var(--channel-${channel})` }} aria-hidden />
                  <span className="min-w-0 leading-snug">{item.label}</span>
                </Link>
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
  admin,
  syncStatus,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
  admin: boolean;
  syncStatus: SyncStatus | null;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const bookmarksButton = useRef<HTMLButtonElement>(null);
  const closeBookmarks = useCallback(() => setBookmarksOpen(false), []);
  const activeGroup = activeNavGroup(pathname);
  // Before the saved state loads, only the group holding this page is open.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    activeGroup ? { [activeGroup]: true } : {},
  );

  const setGroupOpen = useCallback((id: string, open: boolean | ((current: boolean) => boolean)) => {
    setOpenGroups((current) => {
      const value = typeof open === "function" ? open(current[id] === true) : open;
      if (current[id] === value) return current;
      const next = { ...current, [id]: value };
      try {
        window.localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
    const saved = readSavedGroups() ?? {};
    // The group holding this page stays open, and is saved as open.
    setOpenGroups((current) => {
      const next = { ...saved, ...current };
      try {
        window.localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setReady(true);
  }, []);

  // Opening a page opens the group it sits in.
  useEffect(() => {
    if (activeGroup) setGroupOpen(activeGroup, true);
  }, [activeGroup, setGroupOpen]);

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
        className={`ark-chrome-nav fixed inset-y-0 left-0 z-[60] md:z-40 flex w-[var(--sidebar-width)] flex-col overflow-hidden transition-[width,transform] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Main navigation"
        data-collapsed={desktopCollapsed ? "true" : "false"}
        suppressHydrationWarning
      >
        <div
          className={`shrink-0 transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            desktopCollapsed ? "px-2 py-4" : "px-4 pt-7 pb-6"
          }`}
        >
          {desktopCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <SidebarLogo logo={WORDMARK} width={46} />
              <SidebarToggle collapsed={desktopCollapsed} onToggle={toggleCollapsed} className="hidden md:flex" />
            </div>
          ) : (
            <div className="relative flex w-full justify-center">
              <SidebarLogo logo={LOCKUP} width={136} />
              <SidebarToggle collapsed={desktopCollapsed} onToggle={toggleCollapsed} className="absolute -right-1.5 -top-3.5 !hidden md:!flex" />
            </div>
          )}
        </div>

        <nav
          id="primary-nav"
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            desktopCollapsed ? "flex flex-col items-center gap-1 px-2 py-3" : "px-4 pb-4"
          }`}
          aria-label="Primary"
        >
          <div className={desktopCollapsed ? "flex flex-col items-center gap-1" : "flex flex-col gap-1"}>
            {user ? (
              <>
                <BookmarksButton
                  collapsed={desktopCollapsed}
                  open={bookmarksOpen}
                  onToggle={() => setBookmarksOpen((current) => !current)}
                  buttonRef={bookmarksButton}
                />
                {desktopCollapsed ? <div className="nav-rule my-1.5 w-8" role="separator" /> : null}
              </>
            ) : null}
            {sidebarFor(admin).map((entry, index) => {
              const rule =
                desktopCollapsed && index > 0 ? <div className="nav-rule my-1.5 w-8" role="separator" /> : null;
              if (entry.kind === "sales") {
                return (
                  <Fragment key="sales">
                    {rule}
                    <SalesNavGroup
                      pathname={pathname}
                      collapsed={desktopCollapsed}
                      open={openGroups.sales === true}
                      onToggle={() => setGroupOpen("sales", (current) => !current)}
                      onNavigate={() => setMobileOpen(false)}
                    />
                  </Fragment>
                );
              }
              if (entry.kind === "group") {
                return (
                  <Fragment key={entry.group.id}>
                    {rule}
                    <NavGroupMenu
                      group={entry.group}
                      pathname={pathname}
                      collapsed={desktopCollapsed}
                      open={openGroups[entry.group.id] === true}
                      onToggle={() => setGroupOpen(entry.group.id, (current) => !current)}
                      onNavigate={() => setMobileOpen(false)}
                    />
                  </Fragment>
                );
              }
              return (
                <Fragment key={entry.item.href}>
                  {rule}
                  <NavLink
                    href={entry.item.href}
                    label={entry.item.label}
                    icon={entry.item.icon}
                    active={isActive(pathname, entry.item.href)}
                    collapsed={desktopCollapsed}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </Fragment>
              );
            })}
          </div>
        </nav>
      </aside>

      {user && bookmarksOpen ? (
        <BookmarksFlyout
          trigger={bookmarksButton}
          onClose={closeBookmarks}
          onNavigate={() => {
            closeBookmarks();
            setMobileOpen(false);
          }}
        />
      ) : null}

      <div className="h-full min-h-0 overflow-y-auto overscroll-none bg-canvas transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] md:pl-[var(--sidebar-width)]">
        <header className="sticky top-0 z-50 flex h-16 items-center justify-between gap-3 border-b border-line bg-canvas px-4 md:px-14">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="btn btn-secondary h-9 w-9 shrink-0 !p-0 md:hidden"
              aria-label="Menu"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="primary-nav"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
              </svg>
            </button>
            <GlobalSearch />
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <DashboardHeaderActions syncStatus={syncStatus} />
            {user ? (
              <p className="hidden whitespace-nowrap text-sm text-muted lg:block">
                Hi, {firstNameFromSession(user.name, user.email)}!
              </p>
            ) : null}
            <ProfileMenu user={user} />
          </div>
        </header>

        <main id="main" className="w-full px-4 pt-1.5 pb-6 md:px-14 md:pt-2.5 md:pb-8">
          <PageNoteProvider>
            <div className="shell-head">
              <Suspense fallback={<span className="my-2.5 block h-8 w-56 animate-pulse rounded-[14px] bg-cream" />}>
                <PageHead own={false} />
              </Suspense>
            </div>
            {children}
          </PageNoteProvider>
        </main>
      </div>
      <AskChat />
    </div>
  );
}