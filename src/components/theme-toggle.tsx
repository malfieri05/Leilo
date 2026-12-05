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

export function ThemeSwitch({ className = "" }: { className?: string }) {
  const labelId = useId();
  const dark = useIsDark();

  return (
    <div className={`flex items-center justify-center gap-3 ${className}`}>
      <span id={labelId} className="text-sm font-medium text-on-chrome/90">
        Dark mode
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-labelledby={labelId}
        onClick={() => setTheme(dark ? "light" : "dark")}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime ${
          dark ? "bg-lime" : "bg-white/25"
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