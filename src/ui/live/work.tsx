"use client";
import { Check, LoaderCircle, X } from "lucide-react";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import type { LiveEvent, LiveReply } from "@/server/contracts";
import { toast } from "@/ui/kit/toast";
import { useShell } from "@/ui/shell/context";
import { NODES } from "./map";
import { nodeOf, sayOf, weave } from "./script";

const ask = async (q: string): Promise<LiveReply> => {
  const res = await fetch(`/app/progress${q}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`progress answered ${res.status}`);
  return res.json();
};

/** Follows what the server writes down while something runs. Nothing here is guessed: no entry, no picture. */
export async function follow<T>(work: () => Promise<T>, attacks: { id: string; name: string }[], onEvents: (e: LiveEvent[]) => void): Promise<T> {
  const EVERY = 700;
  let events: LiveEvent[] = [], running = true;
  const seen = new Set<string>();
  const first = await ask("").catch(() => null);
  let seq = first?.seq ?? null;
  first?.gate.forEach((g) => seen.add(g.id));
  const look = async () => {
    try {
      if (seq === null) return;
      const r = await ask(`?after=${seq}`);
      seq = r.seq;
      const gate = r.gate.filter((g) => !seen.has(g.id));
      gate.forEach((g) => seen.add(g.id));
      if (r.events.length || gate.length) onEvents(events = [...events, ...weave(r.events, gate, attacks)]);
    } catch (e) { console.warn("Could not read the progress", e); }
  };
  const done = work().finally(() => { running = false; });
  while (running) { await Promise.race([done.catch(() => null), new Promise((f) => setTimeout(f, EVERY))]); if (running) await look(); }
  await look();
  return done;
}

/** What the server action said. */
type Outcome = { ok: boolean; message: string } | void;
export interface Job { key: number; title: string; events: LiveEvent[]; done: boolean; message: string | null }
interface Work {
  /** What the agents are doing now, or just did. */
  job: Job | null; busy: boolean; dismiss: () => void;
  /** Runs a server action and follows it. `then` runs as soon as the server is done. */
  run: (title: string, work: () => Promise<Outcome>, then?: () => void) => void;
}
const Ctx = createContext<Work | null>(null);
export function useWork(): Work {
  const v = use(Ctx);
  if (!v) throw new Error("useWork needs WorkProvider");
  return v;
}
/** How long the outcome stays up. */
const LINGER = 5000;

export function WorkProvider({ children }: { children: ReactNode }) {
  const { attacks } = useShell();
  const [job, setJob] = useState<Job | null>(null);
  const [, start] = useTransition();
  const key = useRef(0), running = useRef(false);
  const dismiss = useCallback(() => setJob((j) => (j?.done ? null : j)), []);
  const run = useCallback<Work["run"]>((title, work, then) => {
    if (running.current) return;
    running.current = true;
    const k = ++key.current;
    const patch = (p: Partial<Job>) => setJob((j) => (j?.key === k ? { ...j, ...p } : j));
    setJob({ key: k, title, events: [], done: false, message: null });
    start(async () => {
      try {
        const r = await follow(work, attacks, (events) => patch({ events }));
        if (r && !r.ok) { setJob(null); toast(r.message, "bad"); return; }
        // With nothing to say, the page itself is the answer.
        if (r?.message) patch({ done: true, message: r.message }); else setJob(null);
        then?.();
      } catch (e) {
        setJob(null);
        if (e && typeof e === "object" && "digest" in e && String(e.digest).startsWith("NEXT_REDIRECT")) throw e;
        console.error(e);
        toast("That did not go through. Nothing was changed. Try again.", "bad");
      } finally { running.current = false; }
    });
  }, [attacks]);
  const over = job?.done ? job.key : null;
  useEffect(() => {
    if (over === null) return;
    const t = setTimeout(dismiss, LINGER);
    return () => clearTimeout(t);
  }, [over, dismiss]);
  const value = useMemo(() => ({ job, busy: !!job && !job.done, dismiss, run }), [job, dismiss, run]);
  return <Ctx value={value}>{children}</Ctx>;
}

/** One line at the bottom while the agents work. The page stays usable. */
export function WorkBar() {
  const { job, dismiss } = useWork();
  const e = job?.events.at(-1);
  return (
    <div role="status" className="shrink-0 empty:hidden">
      {job && (
        <div className="flex min-h-10 items-center gap-2.5 border-t border-line bg-raised px-4 md:rounded-xl md:border md:px-5">
          {job.done ? <Check size={15} className="text-ok" /> : <LoaderCircle size={15} className="animate-spin text-accent-ink" />}
          <span className="shrink-0 font-medium max-sm:hidden">{job.title}</span>
          <span className="min-w-0 flex-1 truncate text-ink-2">{job.done ? job.message : e ? <><span className="text-ink">{e.person?.name ?? NODES[nodeOf(e)].label}</span> {sayOf(e)}</> : "Starting"}</span>
          {job.done ? <button onClick={dismiss} aria-label="Dismiss" className="grid size-7 place-items-center rounded-md text-ink-3 hover:text-ink max-md:size-10"><X size={14} /></button> : job.events.length > 0 && <span className="shrink-0 text-xs text-ink-3 tabular-nums">{job.events.length} steps</span>}
        </div>
      )}
    </div>
  );
}
