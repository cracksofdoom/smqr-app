/**
 * Light and dark appearance. The preference ("auto", "light", "dark") is stored; the resolved theme is
 * written to <html data-theme>, which is what the CSS reads. An inline script in every page's <head>
 * does the same before first paint, so a dark-mode reader never sees a white flash.
 */
import { useEffect, useState } from "react";

export type Pref = "auto" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "smqr.theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export function readPref(): Pref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

export const resolve = (p: Pref): Theme => (p === "auto" ? (media().matches ? "dark" : "light") : p);

function write(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#000000" : "#fbfbfd");
}

/**
 * Applies a new preference. When the browser supports view transitions the new theme is revealed as a circle
 * growing from the control that was pressed, so the change is anchored to its cause. Reduced motion: a plain swap.
 */
export function setPref(p: Pref, origin?: { x: number; y: number }) {
  try {
    if (p === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  const next = resolve(p);
  window.dispatchEvent(new CustomEvent("smqr-theme", { detail: p }));
  if (document.documentElement.dataset.theme === next) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }).startViewTransition;
  if (!vt || reduce || !origin) return write(next);

  document.documentElement.classList.add("theme-switching");
  const t = vt.call(document, () => write(next));
  const r = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
  t.ready
    .then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${r}px at ${origin.x}px ${origin.y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
      ).finished,
    )
    .catch(() => {})
    .finally(() => document.documentElement.classList.remove("theme-switching"));
}

/** The current preference and resolved theme, kept in step with the system setting while on "auto". */
export function useTheme() {
  const [pref, setP] = useState<Pref>(readPref);
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? resolve(readPref()));
  useEffect(() => {
    const onPref = (e: Event) => { const p = (e as CustomEvent<Pref>).detail; setP(p); setTheme(resolve(p)); };
    const m = media();
    const onSystem = () => {
      if (readPref() !== "auto") return;
      const t = resolve("auto");
      write(t);
      setTheme(t);
    };
    window.addEventListener("smqr-theme", onPref);
    m.addEventListener("change", onSystem);
    return () => { window.removeEventListener("smqr-theme", onPref); m.removeEventListener("change", onSystem); };
  }, []);
  return { pref, theme };
}
