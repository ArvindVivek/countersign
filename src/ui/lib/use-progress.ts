"use client";
import { useEffect, useState } from "react";
import { toolName } from "./meta";

/** `title` is the newest journal entry since the work began, `done` how many there are, `calls` what a running attack has tried. */
export interface ProgressReply { seq: number; done: number; title: string | null; calls: { id: string; tool: string; message: string }[] }
export interface Progress { done: number; calls: number; text: string }

const EVERY = 1500;

/** Follows a running server action through what the server writes down as it works. Nothing here is guessed: no entry, no text. */
export function useProgress(running: string | null): Progress | null {
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout>, start: number | null = null, last = 0;
    const stop = new AbortController(), old = new Set<string>(), seen = new Set<string>();
    const ask = async () => {
      try {
        const res = await fetch(`/app/progress${start === null ? "" : `?after=${start}`}`, { signal: stop.signal, cache: "no-store" });
        if (res.ok) {
          const r = (await res.json()) as ProgressReply;
          if (start === null) { start = last = r.seq; r.calls.forEach((c) => old.add(c.id)); }
          else {
            const fresh = r.calls.filter((c) => !old.has(c.id) && !seen.has(c.id));
            fresh.forEach((c) => seen.add(c.id));
            const call = fresh.at(-1), done = r.done, calls = seen.size;
            if (r.title && r.seq > last) setProgress({ done, calls, text: r.title });
            else if (call) setProgress({ done, calls, text: `${toolName(call.tool)}. ${call.message}` });
            last = r.seq;
          }
        }
      } catch (e) { if (!stop.signal.aborted) console.warn("Could not read the progress", e); }
      if (!stop.signal.aborted) timer = setTimeout(ask, start === last && !seen.size ? EVERY / 2 : EVERY);
    };
    void ask();
    return () => { stop.abort(); clearTimeout(timer); setProgress(null); };
  }, [running]);
  return progress;
}
