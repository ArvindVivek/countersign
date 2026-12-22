"use client";
import { Check, Lock, PencilLine, Play, ScanText, Search, UserRound, Workflow, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { AgentStats, LiveEvent, LiveReply } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { Wrap } from "@/ui/kit/page";
import { SealMark } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import { AgentMap } from "@/ui/live/map";
import { Player, usePlayer } from "@/ui/live/player";
import type { NodeId } from "@/ui/live/script";
import { useLive } from "@/ui/live/stage";

/** What each agent is for. The "never" lines are enforced in code: see src/server/agents/wall.ts and the engine. */
const AGENTS: { id: NodeId; name: string; icon: LucideIcon; does: string; can: string; never: string; text: string; bg: string }[] = [
  { id: "reader", name: "Reader", icon: ScanText, does: "Turns an email into facts.", can: "Reads the email", never: "Decides what is true", text: "text-reader", bg: "bg-reader" },
  { id: "investigator", name: "Investigator", icon: Search, does: "Guesses what is going on.", can: "Sees the checked facts", never: "Sees the sender’s words", text: "text-investigator", bg: "bg-investigator" },
  { id: "planner", name: "Planner", icon: Workflow, does: "Picks the next step.", can: "Chooses from a safe list", never: "Approves or pays", text: "text-planner", bg: "bg-planner" },
  { id: "reporter", name: "Reporter", icon: PencilLine, does: "Sums it up for people.", can: "Writes the summary", never: "Changes anything", text: "text-reporter", bg: "bg-reporter" },
];

export function AgentsView({ agents, replay }: { agents: AgentStats[]; replay: number | null }) {
  const live = useLive();
  const [picked, pick] = useState<NodeId | null>(null);
  const [events, setEvents] = useState<LiveEvent[] | null>(null);
  useEffect(() => {
    if (!replay) return;
    let on = true;
    fetch(`/app/progress?case=${replay}`, { cache: "no-store" }).then((r) => r.json()).then((r: LiveReply) => { if (on) setEvents(r.events); }).catch((e) => console.error(e));
    return () => { on = false; };
  }, [replay]);
  const title = events?.find((e) => e.caseTitle)?.caseTitle;
  return (
    <Wrap className="gap-6">
      <section aria-label="The system at work" className="card relative overflow-hidden rounded-2xl">
        <i aria-hidden className="absolute -top-40 left-[10%] size-[420px] rounded-full bg-investigator opacity-[0.12] blur-3xl" /><i aria-hidden className="absolute -top-32 right-[8%] size-[380px] rounded-full bg-reader opacity-[0.1] blur-3xl" />
        <div className="relative flex min-h-14 items-center gap-3 px-5 pt-3">
          <p className="min-w-0 flex-1 truncate font-medium">{events?.length ? <><span className="mr-2 text-ink-3">Replaying</span>{title}</> : "Waiting for work"}</p>
          {replay && <Button size="sm" onClick={() => live.replay(title ?? "Watch it again", replay)}><Play size={12} />Full screen</Button>}
        </div>
        {events?.length ? <Loop events={events} picked={picked} pick={pick} paused={!!live.show} /> : <div className="relative px-3 pt-4 pb-10 sm:px-8"><AgentMap active={null} idle picked={picked} onPick={pick} /></div>}
      </section>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {AGENTS.map((a) => { const s = agents.find((x) => x.id === a.id), on = picked === a.id; return (
          <li key={a.id} className={cn("card card-press relative min-w-0 overflow-hidden p-5", on && "border-current", a.text)}>
            <i aria-hidden className={cn("absolute -top-16 -right-10 size-44 rounded-full opacity-20 blur-2xl", a.bg)} />
            <button aria-pressed={on} onClick={() => pick(on ? null : a.id)} className="relative flex w-full items-center gap-3.5 rounded-lg text-left before:absolute before:-inset-5">
              <span className="relative grid size-14 shrink-0 place-items-center rounded-full"><i aria-hidden className="absolute inset-0 animate-orbit rounded-full [background:conic-gradient(transparent_35%,currentColor)] [mask:radial-gradient(closest-side,transparent_90%,#000_92%)]" /><a.icon size={24} /></span>
              <span className="min-w-0"><span className="block text-lg font-semibold tracking-tight text-ink">{a.name}</span><span className="block text-ink-2">{a.does}</span></span>
            </button>
            <p className="relative mt-5 text-3xl font-semibold tracking-tight text-ink tabular-nums">{(s?.jobs ?? 0).toLocaleString("en-US")}<span className="ml-2 text-sm font-normal tracking-normal text-ink-3">{s?.jobs === 1 ? "job done" : "jobs done"}</span></p>
            <ul className="relative mt-4 grid gap-1.5 border-t border-line pt-4 text-ink-2"><li className="flex items-center gap-2"><Check size={15} className="text-ok" />{a.can}</li><li className="flex items-center gap-2"><X size={15} className="text-bad" />Never: {a.never[0].toLowerCase() + a.never.slice(1)}</li></ul>
          </li>); })}
      </ul>
      <section aria-label="What keeps them in line">
        <h2 className="mb-2.5 px-1 font-medium">What keeps them in line</h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[[<SealMark key="s" ruling="proven" size={24} />, "The rule", "Plain code. Counts who could be lying."], [<Lock key="l" size={22} className="text-accent-ink" />, "The gate", "Swytchcode checks every call to the bank."], [<UserRound key="u" size={22} className="text-employee" />, "A person", "Makes the calls and approves the payment."]].map(([icon, name, text], i) => (
            <li key={i} className="card flex items-center gap-4 p-5"><span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-line-strong bg-raised">{icon}</span><span><span className="block text-base font-semibold">{name}</span><span className="text-ink-2">{text}</span></span></li>))}
        </ul>
      </section>
    </Wrap>
  );
}

function Loop({ events, picked, pick, paused }: { events: LiveEvent[]; picked: NodeId | null; pick: (n: NodeId | null) => void; paused: boolean }) {
  const { at } = usePlayer(events, { complete: true, loop: true, paused });
  return <Player events={events} at={at} picked={picked} onPick={(n) => pick(n === picked ? null : n)} className="relative h-[660px]" />;
}
