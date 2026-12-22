"use client";
import { ArrowRight, FastForward, X } from "lucide-react";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import type { LiveEvent, LiveReply } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { toast } from "@/ui/kit/toast";
import { useShell } from "@/ui/shell/context";
import { Player, usePlayer } from "./player";
import { noteOf, weave } from "./script";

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

/** What the server action said. A refusal closes the stage at once, because there is nothing to show. */
type Outcome = { ok: boolean; message: string } | void;
export interface End { text: string; cta: string; go: () => void }
interface Show { key: number; title: string; events: LiveEvent[]; complete: boolean; message: string | null }
interface Live {
  show: Show | null; over: boolean; close: () => void;
  /** What stands at the end of the show. The story puts its next step there. */
  end: End | null; setEnd: (e: End | null) => void;
  /** Runs a server action on the stage. `then` runs as soon as the server is done, so the page behind is ready. */
  run: (title: string, work: () => Promise<Outcome>, then?: () => void) => void;
  replay: (title: string, number: number) => void;
}
const Ctx = createContext<Live | null>(null);
export function useLive(): Live {
  const v = use(Ctx);
  if (!v) throw new Error("useLive needs LiveProvider");
  return v;
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { attacks } = useShell();
  const [show, setShow] = useState<Show | null>(null);
  const [overKey, setOver] = useState(-1);
  const [end, setEnd] = useState<End | null>(null);
  const [, start] = useTransition();
  const key = useRef(0);
  const close = useCallback(() => setShow(null), []);
  const open = useCallback((title: string) => { const k = ++key.current; setShow({ key: k, title, events: [], complete: false, message: null }); return (p: Partial<Show>) => setShow((s) => (s?.key === k ? { ...s, ...p } : s)); }, []);
  const run = useCallback<Live["run"]>((title, work, then) => {
    const patch = open(title);
    start(async () => {
      try {
        const r = await follow(work, attacks, (events) => patch({ events }));
        if (r && !r.ok) { setShow(null); toast(r.message, "bad"); return; }
        patch({ complete: true, message: r?.message ?? null });
        then?.();
      } catch (e) {
        if (e && typeof e === "object" && "digest" in e && String(e.digest).startsWith("NEXT_REDIRECT")) throw e;
        console.error(e);
        setShow(null);
        toast("That did not go through. Nothing was changed. Try again.", "bad");
      }
    });
  }, [attacks, open]);
  const replay = useCallback<Live["replay"]>((title, number) => {
    const patch = open(title);
    ask(`?case=${number}`).then((r) => { if (r.events.length) patch({ events: r.events, complete: true }); else { setShow(null); toast("Nothing has happened on this request yet.", "bad"); } })
      .catch((e) => { console.error(e); setShow(null); toast("That could not be played. Try again.", "bad"); });
  }, [open]);
  const value = useMemo(() => ({ show, over: !!show && overKey === show.key, close, end, setEnd, run, replay }), [show, overKey, close, end, run, replay]);
  return <Ctx value={value}>{children}{show && <Stage key={show.key} show={show} onOver={() => setOver(show.key)} />}</Ctx>;
}

/** Takes the whole screen while the agents work. Skipping never stops the work, only the show. */
function Stage({ show, onOver }: { show: Show; onOver: () => void }) {
  const { close } = useLive();
  const [speed, setSpeed] = useState(1);
  const [leaving, leave] = useState(false);
  const { at, over } = usePlayer(show.events, { complete: show.complete, speed, paused: leaving });
  useEffect(() => { if (over) onOver(); }, [over, onOver]);
  useEffect(() => { if (leaving && show.complete) close(); }, [leaving, show.complete, close]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") leave(true); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const e = show.events[at];
  return (
    <div role="dialog" aria-modal="true" aria-label={show.title} className="fixed inset-0 z-40 animate-fade bg-canvas/80 backdrop-blur-xl md:p-5">
      <div className="aura mx-auto flex h-full max-w-[1320px] flex-col overflow-hidden border-line-strong md:rounded-2xl md:border">
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
          <span aria-hidden className="relative grid size-2.5 place-items-center">{!over && <i className="absolute inset-0 animate-ring rounded-full bg-ok" />}<i className="size-2.5 rounded-full bg-ok" /></span>
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">{show.title}</h2>
          {!over && !leaving && <Button size="sm" look="quiet" aria-pressed={speed > 1} onClick={() => setSpeed(speed > 1 ? 1 : 2.5)} className={speed > 1 ? "text-accent-ink" : undefined}><FastForward size={14} /><span className="max-sm:sr-only">Faster</span></Button>}
          <Button size="sm" busy={leaving} onClick={() => leave(true)}>{leaving ? "Finishing" : over ? "Close" : "Skip"}{!leaving && <X size={13} />}</Button>
        </header>
        <Player events={show.events} at={at} speed={speed} className="flex-1" />
        <footer role="status" className="flex min-h-18 shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line bg-surface/60 px-4 py-3 sm:px-6">
          {over ? <EndBar message={show.message} onClose={() => leave(true)} /> : <p className="line-clamp-2 min-w-0 flex-1 text-base text-ink-2 lg:hidden">{e ? noteOf(e, true) : "Starting"}</p>}
          {!over && <i aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-ink/8 max-lg:hidden"><i className="block h-full rounded-full bg-accent-ink transition-[width] duration-700" style={{ width: `${show.events.length ? ((at + 1) / (show.events.length + (show.complete ? 0 : 3))) * 100 : 2}%` }} /></i>}
        </footer>
      </div>
    </div>
  );
}
function EndBar({ message, onClose }: { message: string | null; onClose: () => void }) {
  const { end: slot } = useLive();
  return <><p className="min-w-0 flex-1 basis-52 text-base">{slot?.text ?? message ?? "That is everything that happened."}</p><div className="flex gap-2"><Button look={slot ? "plain" : "primary"} onClick={onClose}>See the result</Button>{slot && <Button look="primary" onClick={slot.go}>{slot.cta}<ArrowRight size={14} /></Button>}</div></>;
}
