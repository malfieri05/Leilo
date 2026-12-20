"use client";

import { useId, useLayoutEffect, useState } from "react";
import { applyTheme, readThemeChoice, resolveTheme, setTheme, THEME_STORAGE_KEY } from "@/lib/theme";

export function ThemeLock() {
  useLayoutEffect(() => {
    const sync = () => {
      const choice = readThemeChoice(localStorage.getItem(THEME_STORAGE_KEY));
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      applyTheme(resolveTheme(choice, prefersDark));
    };
    sync();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readThemeChoice(localStorage.getItem(THEME_STORAGE_KEY)) === "system") sync();
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return null;
}

function useIsDark() {
  const [dark, setDark] = useState(false);
  useLayoutEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/** 40px round light/dark toggle for the page header. Only switches the theme. */
export function ThemeIconToggle({ className = "" }: { className?: string }) {
  const dark = useIsDark();
  return (
    <button
      type="button"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={`theme-icon-toggle inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-current transition-colors ${className}`}
    >
      {dark ? (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
        </svg>
      )}
    </button>
  );
}

export function ThemeSwitch({ className = "", onChrome = false }: { className?: string; onChrome?: boolean }) {
  const labelId = useId();
  const dark = useIsDark();

  return (
    <div className={`flex items-center justify-center gap-3 ${className}`}>
      <span id={labelId} className={`text-sm font-medium ${onChrome ? "text-on-chrome/90" : "text-heading"}`}>
        Dark mode
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-labelledby={labelId}
        onClick={() => setTheme(dark ? "light" : "dark")}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors ${
          dark ? "bg-sky" : onChrome ? "bg-white/25" : "bg-heading/25"
        }`}
      >
        <span
          aria-hidden
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-transform ${
            dark ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}