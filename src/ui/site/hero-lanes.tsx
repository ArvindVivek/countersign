"use client";
import { Check, HatGlasses, Hourglass, PhoneCall, PhoneOff, type LucideIcon } from "lucide-react";
import { Switch } from "radix-ui";
import { useMemo, useState } from "react";
import { settle } from "@/core/settle";
import { IMAGINED_CALL_ID, simulateThief } from "@/core/thief";
import type { Party, ThiefResult } from "@/core/types";
import { cn } from "@/ui/lib/format";
import { EVIDENCE_ICON, PARTY, partyKind } from "@/ui/lib/meta";
import { CLERK, MAILBOX, PHONE, claim, contacts, evidence } from "./fixture";

const real = settle(claim, evidence, contacts);
const NEEDED = 2;

export function HeroLanes() {
  const [controlled, setControlled] = useState<Party[]>([]);
  const sim = useMemo(() => (controlled.length ? simulateThief({ claim, evidence, contacts, controlled }) : null), [controlled]);
  const on = (p: Party) => controlled.includes(p);
  const toggle = (p: Party) => setControlled((c) => (c.includes(p) ? c.filter((x) => x !== p) : [...c, p]));
  const lane = (p: Party) => ({ party: p, on: on(p), onToggle: () => toggle(p) });

  return (
    <section id="try" aria-label="Try the rule on a bank change" className="grid scroll-mt-16 grid-cols-2 border-line-strong max-md:-mx-5 max-lg:border-t md:max-lg:border-l md:border-r md:grid-cols-3 md:grid-rows-[auto_1fr_auto]">
      <LaneFill on={on(MAILBOX)} className="col-span-2 col-start-1 row-start-1 row-end-3 md:col-span-1 md:col-start-1" />
      <LaneFill on={on(PHONE)} className="col-start-1 row-start-3 row-end-5 max-md:border-t md:col-start-2 md:row-start-1 md:row-end-3 md:border-l" />
      <LaneFill on={on(CLERK)} className="col-start-2 row-start-3 row-end-5 border-l max-md:border-t md:col-start-3 md:row-start-1 md:row-end-3" />

      <LaneHead {...lane(MAILBOX)} name="Dana’s mailbox" sub="Sent the request" className="col-span-2 col-start-1 row-start-1 md:col-span-1 md:col-start-1" />
      <div className="col-span-2 col-start-1 row-start-2 px-5 pb-6 md:col-span-1 md:col-start-1">
        <ul className={cn("divide-y rounded-md border bg-surface transition-colors duration-200", on(MAILBOX) ? "divide-risk/30 border-risk" : "divide-line border-line-strong")}>
          {evidence.map((e, i) => {
            const Icon = on(MAILBOX) ? HatGlasses : EVIDENCE_ICON[e.kind];
            return (
              <li key={e.id} className="flex items-start gap-2.5 px-3 py-2 text-[14px] leading-5 md:py-2.5">
                <Icon size={16} style={{ transitionDelay: `${i * 35}ms` }} className={cn("mt-0.5 transition-colors", on(MAILBOX) ? "text-risk" : "text-ink-3")} />{e.label}
              </li>
            );
          })}
        </ul>
        <p className={cn("mt-2.5 text-[14px] leading-5", on(MAILBOX) ? "text-risk" : "text-ink-2")}>
          {on(MAILBOX) ? "The thief can fake all five." : "All five count as one."}
        </p>
      </div>

      <LaneHead {...lane(PHONE)} name="Harbor Paving’s phone" sub="From the subcontract" className="col-start-1 row-start-3 md:col-start-2 md:row-start-1" />
      <LaneHead {...lane(CLERK)} name="Luis in payables" sub="Logs our calls" className="col-start-2 row-start-3 md:col-start-3 md:row-start-1" />
      <div className="col-span-2 col-start-1 row-start-4 px-5 pb-6 md:col-start-2 md:row-start-2"><CallSlot sim={sim} /></div>

      <Verdict sim={sim} />
    </section>
  );
}

const LaneFill = ({ on, className }: { on: boolean; className: string }) => (
  <div aria-hidden className={cn("border-line-strong transition-colors duration-200", on && "bg-risk-soft", className)} />
);

function LaneHead({ party, name, sub, on, onToggle, className }: { party: Party; name: string; sub: string; on: boolean; onToggle: () => void; className: string }) {
  const kind = PARTY[partyKind(party)];
  return (
    <div className={cn("flex flex-col justify-between px-5 pt-5 pb-3 md:pt-8", className)}>
      <div>
        <p className="flex items-start gap-2 text-[16px] leading-[22px] font-semibold"><kind.icon size={18} className={cn("mt-0.5", kind.text)} />{name}</p>
        <p className="mt-0.5 text-[14px] leading-5 text-ink-2">{sub}</p>
      </div>
      <label className={cn("mt-2 flex min-h-11 items-center gap-2.5 text-[14px] leading-[18px] select-none", on ? "font-medium text-risk" : "text-ink")}>
        <Switch.Root checked={on} onCheckedChange={onToggle} aria-label={`The thief controls: ${name}`}
          className="relative h-6 w-10 shrink-0 rounded-full border border-ink-3 bg-surface transition-colors data-[state=checked]:border-risk data-[state=checked]:bg-risk">
          <Switch.Thumb className="block size-4 translate-x-[3px] rounded-full bg-ink-3 transition-transform duration-150 data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-surface" />
        </Switch.Root>
        <span>Thief controls this</span>
      </label>
    </div>
  );
}

function CallSlot({ sim }: { sim: ThiefResult | null }) {
  const state = !sim ? "empty" : sim.faked.includes(IMAGINED_CALL_ID) ? "faked" : "no";
  const { Icon, title, text } = {
    empty: { Icon: PhoneCall, title: "Still missing: one recorded call", text: "Whoever answers the phone, or the employee who logs the call, could fake this one alone." },
    faked: { Icon: HatGlasses, title: "The call comes back as a false yes", text: "The thief answers the phone, or writes down an answer nobody gave." },
    no: { Icon: PhoneOff, title: "Harbor Paving says no", text: "The thief does not control this call, so it exposes the lie." },
  }[state];
  return (
    <div key={state} className={cn("animate-pop rounded-md border-2 px-4 py-3.5", state === "faked" ? "border-risk bg-surface" : state === "no" ? "border-ok bg-surface" : "border-dashed border-ink-3 bg-canvas")}>
      <p className={cn("flex items-start gap-2.5 text-[16px] leading-6 font-semibold", state === "faked" ? "text-risk" : state === "no" ? "text-ok" : "text-ink")}><Icon size={18} className="mt-[3px]" />{title}</p>
      <p className="num mt-1.5 text-[20px] leading-7">(555) 555-0100</p>
      <p className="mt-1 text-[14px] leading-5 text-ink-2">{text}</p>
    </div>
  );
}

function verdict(sim: ThiefResult | null): { Icon: LucideIcon; title: string; text: string; tone: string } {
  if (!sim) return {
    Icon: Hourglass, tone: "bg-warn-soft text-warn", title: "The $48,200 waits.",
    text: "One mailbox could have faked everything that agrees, and nobody has called the number in the subcontract.",
  };
  if (sim.moneyMoves) return {
    Icon: HatGlasses, tone: "bg-risk text-surface", title: "The rule loses, and the change is accepted.",
    text: "Two parties working together can beat it. A person still has to approve a payment to a new account.",
  };
  return {
    Icon: Check, tone: "bg-ok-soft text-ok", title: "The $48,200 does not move.",
    text: sim.ruling.code === "trusted_denial" ? "We call the number in the subcontract, and Harbor Paving says it never changed banks."
      : sim.ruling.code === "one_party" ? "Every yes could come from one party, and the rule needs two." : sim.explanation,
  };
}

function Verdict({ sim }: { sim: ThiefResult | null }) {
  const v = verdict(sim);
  const have = (sim?.ruling ?? real).fewestForgers;
  const loses = !!sim?.moneyMoves;
  return (
    <div role="status" className={cn("col-span-2 col-start-1 row-start-5 flex flex-col gap-x-8 gap-y-3 px-5 py-5 transition-colors duration-200 sm:flex-row sm:justify-between md:col-span-3 md:col-start-1 md:row-start-3 md:min-h-[136px]", v.tone)}>
      <div className="flex min-w-0 gap-3">
        <v.Icon size={24} className="mt-0.5" />
        <div>
          <p className="text-[22px] leading-7 font-semibold tracking-[-0.01em]">{v.title}</p>
          <p className={cn("mt-1 max-w-[52ch] text-[15px] leading-[22px]", !loses && "text-ink")}>{v.text}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 max-sm:pl-9 sm:flex-col sm:items-end sm:gap-1.5">
        <span aria-hidden className="flex gap-1.5">
          {Array.from({ length: NEEDED }, (_, i) => (
            <span key={i} className={cn("grid size-7 place-items-center rounded-md border-2 border-current", i >= have && "border-dashed opacity-70")}>{i < have && <Check size={16} />}</span>
          ))}
        </span>
        <span className={cn("text-[14px] leading-5", !loses && "text-ink")}>{Math.min(have, NEEDED)} of {NEEDED} separate parties</span>
      </div>
    </div>
  );
}
