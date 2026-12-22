export type ThemeChoice = "system" | "light" | "dark";
const KEY = "cs-theme";

/** Runs before first paint, so the page never flashes the wrong theme. */
export const THEME_SCRIPT = `(function(){try{var m=matchMedia("(prefers-color-scheme: dark)");var a=function(){var t=localStorage.getItem("${KEY}");document.documentElement.dataset.theme=t==="light"?t:t==="system"&&!m.matches?"light":"dark"};a();m.addEventListener("change",a)}catch(e){document.documentElement.dataset.theme="dark"}})()`;

export function readTheme(): ThemeChoice {
  const t = typeof window === "undefined" ? null : localStorage.getItem(KEY);
  return t === "light" || t === "system" ? t : "dark";
}
export function setTheme(t: ThemeChoice) {
  localStorage.setItem(KEY, t);
  document.documentElement.dataset.theme = t !== "system" ? t : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
