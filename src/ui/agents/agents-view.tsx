"use client";
import { Check, Lock, PencilLine, ScanText, Search, UserRound, Workflow, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { AgentStats, LiveEvent } from "@/server/contracts";
import { Tile } from "@/ui/kit/bits";
import { Wrap } from "@/ui/kit/page";
import { cn, time } from "@/ui/lib/format";
import { AgentMap, NODES } from "@/ui/live/map";
import { nodeOf, sayOf } from "@/ui/live/script";
import { useWork } from "@/ui/live/work";

/** What each agent is for. The "never" lines are enforced in code: see src/server/agents/wall.ts and the engine. */
const AGENTS: { id: string; name: string; icon: LucideIcon; does: string; can: string; never: string }[] = [
  { id: "reader", name: "Reader", icon: ScanText, does: "Turns an email into facts", can: "Reads the email", never: "Decides what is true" },
  { id: "investigator", name: "Investigator", icon: Search, does: "Works out what is likely going on", can: "Sees the checked facts", never: "Sees the sender’s words" },
  { id: "planner", name: "Planner", icon: Workflow, does: "Picks the next step", can: "Chooses from a safe list", never: "Approves or pays" },
  { id: "reporter", name: "Reporter", icon: PencilLine, does: "Sums it up for people", can: "Writes the summary", never: "Changes anything" },
];
const AROUND: { icon: LucideIcon; name: string; text: string }[] = [
  { icon: Check, name: "The rule", text: "Plain code. Counts who could be lying." }, { icon: Lock, name: "The gate", text: "Swytchcode checks every call to the bank." }, { icon: UserRound, name: "A person", text: "Makes the calls and approves large payments." },
];

/** Which model did an agent's last job, and whether that answer was saved from an earlier run. */
const MODELS: Record<string, string> = { "gemma-4-31b-it": "Gemma 4 31B, hosted by Adaption", "countersign-reader": "Our own Qwen3.5-4B, trained with Adaption" };
const modelText = (s: AgentStats) => (s.mode === "rules" ? "Plain code, no model" : `${MODELS[s.model!] ?? s.model}, ${s.mode === "live" ? "live" : "saved answer"}`);

export function AgentsView({ agents, events, number }: { agents: AgentStats[]; events: LiveEvent[]; number: number | null }) {
  return (
    <Wrap className="gap-6">
      <Trace events={events} number={number} />
      <section aria-label="The four agents" className="card overflow-hidden">
        <ul>{AGENTS.map((a) => { const s = agents.find((x) => x.id === a.id); return (
          <li key={a.id} className="grid items-center gap-x-6 gap-y-3 border-b border-line px-5 py-4 last:border-b-0 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_auto]">
            <span className="flex min-w-0 items-center gap-3"><Tile icon={a.icon} size={36} /><span className="min-w-0"><span className="block text-base font-semibold">{a.name}</span><span className="block text-ink-2">{a.does}</span>{s?.model && <span className="block text-xs text-ink-3">{modelText(s)}</span>}</span></span>
            <span className="grid gap-1 text-ink-2 sm:grid-cols-2 sm:gap-4"><span className="flex items-center gap-2"><Check size={14} className="text-ok" />{a.can}</span><span className="flex items-center gap-2"><X size={14} className="text-bad" />Never: {a.never[0].toLowerCase() + a.never.slice(1)}</span></span>
            <span className="text-ink-3 lg:w-24 lg:text-right"><b className="text-base font-semibold text-ink tabular-nums">{(s?.jobs ?? 0).toLocaleString("en-US")}</b> {s?.jobs === 1 ? "job" : "jobs"}</span>
          </li>); })}</ul>
      </section>
      <section aria-label="What keeps them in line">
        <h2 className="mb-2.5 px-1 font-medium">What keeps them in line</h2>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">{AROUND.map((x) => <li key={x.name} className="card flex items-center gap-3 p-4"><Tile icon={x.icon} size={36} /><span><span className="block font-semibold">{x.name}</span><span className="text-ink-2">{x.text}</span></span></li>)}</ul>
      </section>
    </Wrap>
  );
}

/** One request, step by step, on the picture of the system. It follows along while something runs, and stands still otherwise. */
function Trace({ events: past, number }: { events: LiveEvent[]; number: number | null }) {
  const { job, busy } = useWork();
  const live = busy && !!job?.events.length, events = live ? job.events : past;
  const [picked, pick] = useState<string | null>(null);
  const found = events.findIndex((e) => e.id === picked), at = live ? events.length - 1 : found >= 0 ? found : events.length - 1;
  const e = events[at], title = events.find((x) => x.caseTitle)?.caseTitle;
  return (
    <section aria-label="How a request was checked" data-tour="agents" className="card overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4"><h2 className="text-base font-semibold">How a request is checked</h2>{live ? <span className="text-accent-ink">Working now</span> : title && number && <Link href={`/app/requests/${number}`} className="text-ink-2 hover:text-ink hover:underline">Latest: {title}</Link>}</header>
      <div className="border-b border-line px-3 pt-6 pb-10 sm:px-8"><AgentMap quiet active={e ? nodeOf(e) : null} step={at} /></div>
      {events.length ? (
        <ol className="quiet-scroll max-h-80 overflow-y-auto">{events.map((x, i) => { const n = NODES[nodeOf(x)], on = i === at; return (
          <li key={x.id}><button aria-pressed={on} onClick={() => pick(x.id)} className={cn("flex min-h-11 w-full items-start gap-3 border-b border-line px-5 py-2.5 text-left outline-offset-[-2px] hover:bg-hover", on && "bg-selected hover:bg-selected")}>
            <span className="w-5 shrink-0 text-right text-ink-3 tabular-nums">{i + 1}</span><span className={cn("w-28 shrink-0 font-medium", n.ai && "text-accent-ink")}>{x.person?.name ?? n.label}</span><span className="min-w-0 flex-1 text-ink-2">{sayOf(x)}</span>{x.at && <time className="shrink-0 text-xs leading-5 text-ink-3 max-sm:hidden">{time(x.at)}</time>}
          </button></li>); })}</ol>
      ) : <p className="px-5 py-4 text-ink-2">Nothing has been checked yet.</p>}
    </section>
  );
}
