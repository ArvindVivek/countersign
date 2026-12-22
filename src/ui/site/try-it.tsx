"use client";
import { HatGlasses, Mail, Paperclip } from "lucide-react";
import { useMemo, useState } from "react";
import { settle } from "@/core/settle";
import { simulateThief } from "@/core/thief";
import type { Party, ThiefResult } from "@/core/types";
import { cn } from "@/ui/lib/format";
import { PARTY, partyKind } from "@/ui/lib/meta";
import { CLERK, MAILBOX, PHONE, claim, contacts, evidence } from "./fixture";
import { GlassSeal, type SealLook } from "./glass-seal";
import { Heading, SHELL, Text } from "./parts";

const real = settle(claim, evidence, contacts);
const PARTIES: { party: Party; name: string; sub: string }[] = [
  { party: MAILBOX, name: "The vendor’s mailbox", sub: "Sent five emails and files that all agree" },
  { party: PHONE, name: "The vendor’s phone", sub: "The number in your signed contract" },
  { party: CLERK, name: "Your own clerk", sub: "Makes the call and writes it down" },
];

function verdict(sim: ThiefResult | null): { look: SealLook; title: string; text: string; tone: string } {
  if (!sim) return { look: "waiting", tone: "text-warn", title: "The money waits.", text: "Five things agree, but one mailbox could have faked them all." };
  if (sim.moneyMoves) return { look: "stolen", tone: "text-risk", title: "You got it.", text: "Two parties working together can beat the rule. One can’t." };
  return { look: "held", tone: "text-ok", title: "The money stays.", text: sim.ruling.code === "trusted_denial" ? "We call the number in the contract, and the vendor says no." : "Every yes could come from one party. It takes two." };
}

/** The real rule, running in the page. Pick what the thief has and see if the money moves. */
export function TryIt() {
  const [controlled, setControlled] = useState<Party[]>([]);
  const sim = useMemo(() => (controlled.length ? simulateThief({ claim, evidence, contacts, controlled }) : null), [controlled]);
  const v = verdict(sim), have = Math.min(2, (sim?.ruling ?? real).fewestForgers);
  return (
    <section id="try" className="scroll-mt-20 py-16 md:py-24">
      <div className={SHELL}>
        <Heading className="text-center">Try to steal $48,200.</Heading>
        <Text className="mt-3 text-center">A vendor “changes banks”. Pick what your thief controls.</Text>
        <div className="card mt-10 grid items-center gap-x-6 overflow-hidden rounded-[28px] p-4 md:p-8 lg:grid-cols-2">
          <div role="group" aria-label="What the thief controls" className="grid gap-3">
            {PARTIES.map(({ party, name, sub }) => {
              const on = controlled.includes(party), P = PARTY[partyKind(party)], Icon = on ? HatGlasses : P.icon;
              return (
                <button key={party} type="button" role="switch" aria-checked={on} aria-label={`The thief controls: ${name}`}
                  onClick={() => setControlled((c) => (on ? c.filter((x) => x !== party) : [...c, party]))}
                  className={cn("card-press flex items-center gap-4 rounded-2xl border bg-raised p-4 text-left md:p-5", on ? "border-risk/60 bg-risk-soft" : "border-line")}>
                  <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl transition-colors", on ? "bg-risk text-surface" : P.soft, !on && P.text)}><Icon size={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] leading-6 font-semibold">{name}</span>
                    <span className="block text-[14px] text-ink-2">{sub}</span>
                    {party === MAILBOX && <span aria-hidden className={cn("mt-2 flex gap-1.5", on ? "text-risk" : "text-mailbox")}>{evidence.map((e) => <span key={e.id} className="grid size-6 place-items-center rounded-md border border-current/25">{e.kind === "email" ? <Mail size={12} /> : <Paperclip size={12} />}</span>)}</span>}
                  </span>
                  <span aria-hidden className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-risk" : "bg-ink/12 ring-1 ring-ink-3 ring-inset")}><i className={cn("absolute top-1 left-1 size-5 rounded-full bg-white transition-transform duration-200", on && "translate-x-5")} /></span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-col items-center pb-4 text-center">
            <GlassSeal look={v.look} className="-my-4 w-full max-w-[380px]" />
            <div role="status" className="min-h-[104px]">
              <p className={cn("text-[28px] leading-9 font-semibold tracking-tight", v.tone)}>{v.title}</p>
              <Text className="mx-auto mt-1 max-w-[38ch]">{v.text}</Text>
              <p className="mt-2 text-[13px] text-ink-3">{have} of 2 separate parties</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
