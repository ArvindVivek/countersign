"use client";
import { BookOpen, Inbox, Landmark, Lock, PencilLine, PhoneCall, ScanText, Search, UserRound, Workflow, type LucideIcon } from "lucide-react";
import { SealMark } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import type { NodeId } from "./script";
import { Pulse, Wires, type Point } from "./wire";

interface Node { label: string; icon: LucideIcon | null; at: Point; text: string; bg: string; ai?: boolean }
export const NODES: Record<NodeId, Node> = {
  mail: { label: "Inbox", icon: Inbox, at: [5, 50], text: "text-ink", bg: "bg-ink-2" },
  reader: { label: "Reader", icon: ScanText, at: [19, 50], text: "text-reader", bg: "bg-reader", ai: true },
  investigator: { label: "Investigator", icon: Search, at: [34, 17], text: "text-investigator", bg: "bg-investigator", ai: true },
  records: { label: "Our records", icon: BookOpen, at: [34, 83], text: "text-ink", bg: "bg-ink-2" },
  seal: { label: "The rule", icon: null, at: [50, 50], text: "text-ink", bg: "bg-ink" },
  phone: { label: "Phone call", icon: PhoneCall, at: [50, 90], text: "text-phone", bg: "bg-phone" },
  planner: { label: "Planner", icon: Workflow, at: [66, 17], text: "text-planner", bg: "bg-planner", ai: true },
  person: { label: "A person", icon: UserRound, at: [66, 83], text: "text-employee", bg: "bg-employee" },
  gate: { label: "Gate", icon: Lock, at: [81, 50], text: "text-accent-ink", bg: "bg-accent-ink" },
  reporter: { label: "Reporter", icon: PencilLine, at: [90, 14], text: "text-reporter", bg: "bg-reporter", ai: true },
  bank: { label: "Bank", icon: Landmark, at: [95, 50], text: "text-ok", bg: "bg-ok" },
};
const WIRES: [NodeId, NodeId][] = [
  ["mail", "reader"], ["reader", "investigator"], ["reader", "records"], ["investigator", "seal"], ["records", "seal"], ["phone", "seal"],
  ["seal", "planner"], ["planner", "person"], ["planner", "gate"], ["person", "gate"], ["gate", "bank"], ["planner", "reporter"],
];
/** The way in to a part: from where we were, or else its usual way in. */
const wayIn = (from: NodeId | null, to: NodeId) => WIRES.find((w) => w[0] === from && w[1] === to) ?? WIRES.find((w) => w[1] === to);

/** Quiet lights that keep the map alive while nothing runs. */
const IDLE: [number, number][] = [[0, 0], [1, 1.2], [2, 1.5], [3, 2.6], [4, 2.9], [6, 4], [8, 5.2], [10, 6.4]];

/** The whole system in one picture. The part that works right now lights up, and a light runs along the wire that led there. */
export function AgentMap({ active, before, step = 0, bad, idle, quiet, className }: {
  active: NodeId | null; before?: NodeId | null; step?: number; bad?: boolean; idle?: boolean; /** One accent, no moving light: for the app. */ quiet?: boolean; className?: string;
}) {
  const way = active && active !== before ? wayIn(before ?? null, active) : undefined;
  return (
    <div role="img" aria-label="How a request moves through the system" className={cn("relative h-[190px] w-full select-none sm:h-[250px]", className)}>
      <Wires wires={WIRES.map((w) => ({ from: NODES[w[0]].at, to: NODES[w[1]].at, className: w === way ? (quiet ? "text-accent-ink" : NODES[w[1]].text) : undefined }))} />
      {idle && !active && IDLE.map(([w, delay]) => <Pulse key={w} from={NODES[WIRES[w][0]].at} to={NODES[WIRES[w][1]].at} className={cn(NODES[WIRES[w][1]].bg, NODES[WIRES[w][1]].text)} seconds={1.1} delay={delay} every={8} />)}
      {way && !quiet && <Pulse key={`${step}-${way[1]}`} from={NODES[way[0]].at} to={NODES[way[1]].at} className={cn(NODES[way[1]].bg, NODES[way[1]].text)} seconds={0.55} />}
      {(Object.keys(NODES) as NodeId[]).map((id) => {
        const n = NODES[id], on = active === id, Icon = n.icon;
        const tile = (
          <span className={cn("relative grid size-9 place-items-center rounded-xl border bg-raised transition-all duration-300 sm:size-13 sm:rounded-2xl", on ? cn("border-current", !quiet && "scale-115") : "border-line-strong", on && bad ? "text-bad" : quiet ? (on ? "text-accent-ink" : n.ai ? "text-ink" : "text-ink-2") : n.text)}>
            {on && !quiet && <i className={cn("absolute inset-0 animate-ring rounded-[inherit] border-2 border-current")} />}
            <i className={cn("absolute inset-0 rounded-[inherit] transition-opacity duration-300", bad && on ? "bg-bad" : quiet ? "bg-accent-ink" : n.bg, on ? "opacity-25" : n.ai && !quiet ? "opacity-12" : "opacity-0")} />
            {Icon ? <Icon className="relative size-4 sm:size-[22px]" /> : <span className="relative max-sm:scale-75"><SealMark ruling="proven" size={26} /></span>}
          </span>
        );
        const name = <span className={cn("absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-full bg-surface/90 px-1.5 text-xs whitespace-nowrap transition-colors", on ? "font-semibold text-ink" : "text-ink-3 max-sm:hidden")}>{n.label}</span>;
        return <span key={id} className="absolute -translate-1/2" style={{ left: `${n.at[0]}%`, top: `${n.at[1]}%` }}>{tile}{name}</span>;
      })}
    </div>
  );
}
