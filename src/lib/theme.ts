export const THEME_STORAGE_KEY = "leilo-theme";

export type ThemeChoice = "light" | "dark" | "system";
export type ThemeMode = "light" | "dark";

export function readThemeChoice(stored: string | null): ThemeChoice {
  if (stored === "light" || stored === "dark") return stored;
  return "system";
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ThemeMode {
  if (choice === "light" || choice === "dark") return choice;
  return prefersDark ? "dark" : "light";
}

export function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
}

export function setTheme(choice: ThemeChoice) {
  if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
  else localStorage.setItem(THEME_STORAGE_KEY, choice);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(resolveTheme(choice, prefersDark));
}

export function themeBootScript() {
  const key = JSON.stringify(THEME_STORAGE_KEY);
  return `(function(){try{var s=localStorage.getItem(${key});var d=s==="dark"||(s!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;
}
