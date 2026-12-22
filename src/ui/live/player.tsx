"use client";
import { MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import type { LiveEvent } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { cn } from "@/ui/lib/format";
import { noTicketId } from "@/ui/lib/meta";
import { AgentMap, NODES } from "./map";
import { Scene } from "./scene";
import { nodeOf, noteOf, stay, type NodeId } from "./script";

/** Walks through events one at a time. New ones may keep arriving; it waits for them until `complete`. */
export function usePlayer(events: LiveEvent[], { complete, speed = 1, loop = false, paused = false }: { complete: boolean; speed?: number; loop?: boolean; paused?: boolean }) {
  const [at, setAt] = useState(0);
  const ready = at < events.length, over = !ready && complete;
  const wait = ready ? stay(events, at) / speed : over && loop ? 1800 : null;
  useEffect(() => {
    if (wait === null || paused) return;
    const t = setTimeout(() => setAt((n) => (over ? 0 : n + 1)), wait);
    return () => clearTimeout(t);
  }, [at, wait, paused, over]);
  return { at: Math.min(at, events.length - 1), over };
}

const isBad = (e: LiveEvent) => e.gate?.decision === "blocked" || e.ruling?.ruling === "contradicted" || ["rejected", "missing", "rule_skipped", "applied_unproven", "unwind", "recovery", "frozen"].includes(e.type);

/** The map, the picture and the running notes. Used on the stage, on the Agents page and on the public page. */
export function Player({ events, at, speed = 1, notes = true, picked, onPick, className }: { events: LiveEvent[]; at: number; speed?: number; notes?: boolean; picked?: NodeId | null; onPick?: (id: NodeId) => void; className?: string }) {
  const e = events[at], active = e ? nodeOf(e) : null, before = at > 0 ? nodeOf(events[at - 1]) : null;
  const said = events.slice(Math.max(0, at - 5), at + 1).reverse();
  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("flex min-h-0 flex-col", className)}>
        <div className="shrink-0 px-3 pt-4 pb-2 sm:px-8 sm:pt-6 sm:pb-8"><AgentMap active={active} before={before} step={at} bad={!!e && isBad(e)} idle={!e} picked={picked} onPick={onPick} /></div>
        <div className={cn("grid min-h-0 flex-1", notes && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
          <div className="quiet-scroll relative grid min-h-0 place-items-center overflow-x-hidden overflow-y-auto px-4 py-5 sm:px-8"><i aria-hidden className={cn("pointer-events-none absolute top-1/2 left-1/2 size-[420px] -translate-1/2 rounded-full opacity-[0.13] blur-[90px] transition-colors duration-700", e && isBad(e) ? "bg-bad" : active ? NODES[active].bg : "bg-accent-ink")} /><Scene events={events} at={at} speed={speed} /></div>
          {notes && (
            <ol aria-label="What just happened" className="min-h-0 overflow-hidden border-l border-line px-5 py-4 max-lg:hidden">
              {said.map((x, i) => { const n = NODES[nodeOf(x)]; return (
                <li key={x.id} className={cn("flex items-start gap-2.5 py-2 transition-opacity duration-500", i === 0 ? "animate-pop" : i > 2 ? "opacity-35" : "opacity-60")}>
                  {x.person ? <Avatar person={x.person} size={22} /> : <span className={cn("grid size-[22px] shrink-0 place-items-center rounded-md bg-raised", n.text)}>{n.icon ? <n.icon size={13} /> : <i className="size-2 rounded-full bg-current" />}</span>}
                  <span className="min-w-0"><span className={cn("block text-xs", n.text)}>{x.person?.name ?? n.label}</span><span className="line-clamp-2 break-words">{x.gate ? noTicketId(x.title) : noteOf(x, i === 0)}</span></span>
                </li>); })}
            </ol>
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
