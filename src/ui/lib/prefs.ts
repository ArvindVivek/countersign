"use client";
import { useCallback, useSyncExternalStore } from "react";

const subs = new Set<() => void>();
const listen = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** A small per-browser setting. The server always renders the fallback. */
export function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const value = useSyncExternalStore(listen, () => (localStorage.getItem(`cs-${key}`) as T | null) ?? fallback, () => fallback);
  const set = useCallback((v: T) => { localStorage.setItem(`cs-${key}`, v); subs.forEach((f) => f()); }, [key]);
  return [value, set];
}

export function useWide(query: string) {
  return useSyncExternalStore(
    (f) => { const m = matchMedia(query); m.addEventListener("change", f); return () => m.removeEventListener("change", f); },
    () => matchMedia(query).matches, () => false,
  );
}
