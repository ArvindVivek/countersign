"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";

type Item = { id: number; text: string; tone: "ok" | "bad" };
let items: Item[] = [];
let next = 1;
const subs = new Set<() => void>();
const EMPTY: Item[] = [];
const set = (v: Item[]) => { items = v; subs.forEach((f) => f()); };
const drop = (id: number) => set(items.filter((t) => t.id !== id));

export function toast(text: string, tone: "ok" | "bad" = "ok") {
  const id = next++;
  set([...items.slice(-2), { id, text, tone }]);
  setTimeout(() => drop(id), tone === "bad" ? 9000 : 5000);
}

export function Toaster() {
  const list = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => items, () => EMPTY);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[70] max-md:bottom-24 flex flex-col items-center gap-2 px-3">
      {list.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-lg animate-pop items-start gap-2 rounded-lg border border-line-strong bg-surface py-2 pr-2 pl-3 shadow-overlay">
          {t.tone === "ok" ? <CircleCheck size={16} className="mt-0.5 text-ok" /> : <CircleAlert size={16} className="mt-0.5 text-bad" />}
          <span className="min-w-0 break-words">{t.text}</span>
          <button onClick={() => drop(t.id)} aria-label="Dismiss" className="ml-1 grid size-5 shrink-0 place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
