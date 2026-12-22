"use client";
import { Check, ChevronRight, CircleDashed, ShieldOff, HatGlasses, PhoneCall, PhoneOff, Undo2, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Switch } from "radix-ui";
import { useMemo, useState, type ReactNode } from "react";
import { needsTrustedCall } from "@/core/settle";
import { IMAGINED_CALL_ID, simulateThief } from "@/core/thief";
import type { ThiefResult } from "@/core/types";
import { Unbroken } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { Seal } from "@/ui/kit/seal";
import { cn, dayYear, phone } from "@/ui/lib/format";
import { EVIDENCE_ICON, PARTY, TONE_TEXT, partyKind, rulingLook, type Tone } from "@/ui/lib/meta";
import { buildBench, headline, inLine, type Bench, type BenchCase, type Lane, type Placed } from "./lanes";
import { ProofFlow } from "./proof-flow";

const spring = { type: "spring", stiffness: 560, damping: 34, mass: 0.7 } as const;

/** Which parties the thief holds, shared by the ruling at the top of the page and the lanes below it. */
export function useWhatIf(data: BenchCase) {
  const bench = useMemo(() => buildBench(data), [data]);
  const [held, setHeld] = useState<string[]>([]);
  const sim = useMemo(() => {
    const parties = bench.lanes.filter((l) => held.includes(l.key)).map((l) => l.party);
    return parties.length ? simulateThief({ claim: data.claim, evidence: data.evidence, contacts: data.contacts, controlled: parties }) : null;
  }, [bench, held, data]);
  return { bench, held, sim, toggle: (k: string) => setHeld((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k])), clear: () => setHeld([]) };
}
type WhatIf = ReturnType<typeof useWhatIf>;

export function ProofBench({ data, what, onLogCall }: { data: BenchCase; what: WhatIf; onLogCall?: () => void }) {
  const head = headline(data, what.bench.lanes);
  const props = { bench: what.bench, sim: what.sim, held: what.held, toggle: what.toggle, onLogCall, data };
  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="bench" className="@container">
        <h2 id="bench" className="text-lg leading-6 font-semibold text-pretty">{head.lead}</h2>
        {head.rest && <p className="mt-0.5 text-ink-2">{head.rest}</p>}
        <div className="mt-4"><ProofFlow {...props} /></div>
        <p className="mt-2.5 text-ink-3">Press anyone in the middle to ask: what if the thief had them?</p>
        <details className="group mt-3"><summary className="flex w-fit items-center gap-1.5 rounded-md py-1 font-medium text-ink-2 hover:text-ink max-md:min-h-10"><ChevronRight size={14} className="transition-transform group-open:rotate-90" />Every item in full</summary><div className="mt-3"><Wide {...props} /><Narrow {...props} /></div></details>
      </section>
    </MotionConfig>
  );
}

/** The ruling as a seal: one half for each separate party that backs the request. */
export function RulingCard({ data, what }: { data: BenchCase; what: WhatIf }) {
  const { bench, sim, held } = what;
  const real = rulingLook(data.ruling), moves = needsTrustedCall(data.claim.kind);
  const controlled = bench.lanes.filter((l) => held.includes(l.key));
  const view: { tone: Tone; icon: typeof Check; title: string; text: string } = !sim
    ? { tone: real.tone, icon: real.icon, title: real.label, text: data.ruling.reason.replace(/^Not checked\. /, "") }
    : { text: thiefSentence(sim, controlled, moves, bench.slotContact && phone(bench.slotContact.value)), ...(sim.moneyMoves
      ? moves ? { tone: "risk" as Tone, icon: HatGlasses, title: "The money would move" } : { tone: "warn" as Tone, icon: HatGlasses, title: "Passes, but only to the account on file" }
      : { tone: "ok" as Tone, icon: Check, title: "The money would not move" }) };
  const unchecked = !sim && real.label === "Not checked";
  const r = sim?.ruling ?? data.ruling, have = unchecked ? 0 : Math.min(2, r.fewestForgers);
  const halves = [0, 1].map((i) => { const p = i < have ? r.forgerGroup[i] : null; return i >= have ? null : sim ? "text-risk" : p ? PARTY[partyKind(p)].text : TONE_TEXT[view.tone]; });
  const call = data.evidence.find((e) => e.recordedCall && data.ruling.counted.includes(e.id));
  const callYes = sim ? sim.ruling.code === "proven" : call?.result === "confirmed";
  return (
    <MotionConfig reducedMotion="user">
      <div role="status" className="card relative flex items-center gap-x-6 gap-y-4 overflow-hidden p-5 max-sm:flex-col max-sm:items-start md:px-6">
        <i aria-hidden className={cn("pointer-events-none absolute -top-24 -left-20 size-72 rounded-full opacity-[0.16] blur-3xl transition-colors duration-500", GLOW[view.tone])} />
        <Seal halves={halves} tone={view.tone}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={view.title} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={spring} className="block"><view.icon size={26} /></motion.span>
          </AnimatePresence>
        </Seal>
        <div className="relative min-w-0 flex-1">
          <p className={cn("text-2xl font-semibold tracking-tight", TONE_TEXT[view.tone])}>{sim && <span className="mr-2 align-middle text-sm font-medium text-ink-3">What if</span>}{view.title}</p>
          <p className="mt-0.5 max-w-[60ch] text-base text-ink-2">{view.text}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {unchecked ? <Need done risk icon={ShieldOff}>The rule was off</Need> : <Need done={have >= 2} risk={!!sim}>{have} of 2 separate parties</Need>}
            {!unchecked && bench.slotLane !== null && <Need done={!!callYes} risk={!!sim} no={!sim && call?.result === "denied"}>{sim ? (callYes ? "Trusted call faked" : "Trusted call says no") : !call ? "Trusted call not made" : callYes ? "Trusted call said yes" : "Trusted call said no"}</Need>}
          </ul>
        </div>
        {sim && <Button onClick={what.clear} className="relative"><Undo2 size={14} />Back to the real case</Button>}
      </div>
    </MotionConfig>
  );
}
const GLOW: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", risk: "bg-risk", idle: "bg-ink-3" };

const Need = ({ done, risk, no, icon: Icon = Check, children }: { done: boolean; risk: boolean; no?: boolean; icon?: typeof Check; children: ReactNode }) => (
  <li className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", done ? (risk ? "border-risk/40 text-risk" : "border-ok/40 text-ok") : no ? "border-bad/40 text-bad" : "border-dashed border-line-strong text-ink-2")}>
    {done ? <Icon size={13} /> : no ? <X size={13} /> : <CircleDashed size={13} />}{children}
  </li>
);

function thiefSentence(sim: ThiefResult, controlled: Lane[], changes: boolean, callTo: string | null): string {
  const names = controlled.map((l) => inLine(l.name));
  const who = names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const lead = `If the thief controlled ${who}`;
  if (sim.moneyMoves) return changes ? `${lead}, they could fake enough proof to pass.${controlled.length > 1 ? ` This is our limit: it takes ${controlled.length} separate break-ins at once.` : ""}` : `${lead}, the bill would still look right, but it can’t send money anywhere new.`;
  if (changes && callTo && sim.held.includes(IMAGINED_CALL_ID)) return `${lead}, we would still call ${callTo}, and the real person there would say no.`;
  const why = {
    trusted_denial: "a source they don’t control would still say no.",
    one_party: "everything that agrees would still trace back to one party.",
    chain_broken: "the contact they offer would still be unconfirmed.",
    needs_trusted_call: "we would still need a yes from the number we already trust.",
    no_trusted_evidence: "nothing we trust would back the request.", proven: "",
  }[sim.ruling.code];
  return `${lead}, ${why}`;
}

/** More columns than this need a wider page before they stand side by side. */
const MANY = 4;
interface LayoutProps { bench: Bench; sim: ThiefResult | null; held: string[]; toggle: (k: string) => void; onLogCall?: () => void; data: BenchCase }

const covers = (p: Placed, lane: number) => p.from <= lane && lane < p.from + p.span;
const overlap = (a: Placed, b: Placed) => a.from < b.from + b.span && b.from < a.from + a.span;

/** The lowest item in a lane runs to the end of the grid, so a tall one never pushes the lane beside it apart. */
function Wide({ bench, sim, held, toggle, onLogCall, data }: LayoutProps) {
  const n = bench.lanes.length;
  return (
    <div className={cn("quiet-scroll card hidden overflow-x-auto", n > MANY ? "@min-[760px]:block" : "@min-[640px]:block")}>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(132px, 1fr))`, gridTemplateRows: `auto repeat(${bench.rows}, auto) minmax(8px, 1fr)` }}>
        {bench.lanes.map((l, i) => (
          <div key={l.key} aria-hidden style={{ gridColumn: i + 1, gridRow: "1 / -1" }} className={cn("transition-colors duration-150", i > 0 && "border-l border-line", held.includes(l.key) && "bg-risk-soft")}><i className={cn("block h-24 opacity-[0.14] [mask-image:linear-gradient(#000,transparent)]", held.includes(l.key) ? "bg-risk" : PARTY[partyKind(l.party)].bg)} /></div>
        ))}
        {bench.lanes.map((l, i) => <div key={l.key} style={{ gridColumn: i + 1, gridRow: 1 }} className="relative p-3.5 pb-2"><LaneHead lane={l} on={held.includes(l.key)} onToggle={() => toggle(l.key)} /></div>)}
        {bench.slotLane !== null && !bench.slotFilled && (
          <div style={{ gridColumn: bench.slotLane + 1, gridRow: bench.placed.some((p) => covers(p, bench.slotLane!)) ? 2 : "2 / -1" }} className="relative p-2 pt-1"><Slot bench={bench} sim={sim} onLogCall={onLogCall} /></div>
        )}
        {bench.placed.map((p) => (
          <div key={p.item.id} style={{ gridColumn: `${p.from + 1} / span ${p.span}`, gridRow: bench.placed.some((q) => q.row > p.row && overlap(p, q)) ? p.row + 2 : `${p.row + 2} / -1` }} className="relative min-w-0 p-2 pt-1"><Chip placed={p} sim={sim} data={data} /></div>
        ))}
      </div>
    </div>
  );
}

function Narrow({ bench, sim, held, toggle, onLogCall, data }: LayoutProps) {
  return (
    <div className={cn("card divide-y divide-line overflow-hidden", bench.lanes.length > MANY ? "@min-[760px]:hidden" : "@min-[640px]:hidden")}>
      {bench.lanes.map((l, i) => {
        const mine = bench.placed.filter((p) => p.from === i);
        const linked = bench.placed.filter((p) => p.from < i && i < p.from + p.span);
        return (
          <div key={l.key} className={cn("relative p-3.5 pl-4 transition-colors", held.includes(l.key) && "bg-risk-soft")}>
            <i aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px] transition-colors", held.includes(l.key) ? "bg-risk" : PARTY[partyKind(l.party)].bg)} />
            <LaneHead lane={l} on={held.includes(l.key)} onToggle={() => toggle(l.key)} />
            <div className="mt-2 grid grid-cols-1 gap-2">
              {bench.slotLane === i && !bench.slotFilled && <Slot bench={bench} sim={sim} onLogCall={onLogCall} />}
              {mine.map((p) => <Chip key={p.item.id} placed={{ ...p, also: [...p.also, ...bench.lanes.slice(p.from + 1, p.from + p.span).map((x) => x.name)] }} sim={sim} data={data} />)}
              {linked.map((p) => <p key={p.item.id} className="text-xs text-ink-2">Could also fake: {p.item.label}</p>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LaneHead({ lane, on, onToggle }: { lane: Lane; on: boolean; onToggle: () => void }) {
  const p = PARTY[partyKind(lane.party)];
  return (
    <div className="flex h-full flex-col justify-between gap-2">
      <div className="flex items-start gap-2">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", p.soft, p.text)}><p.icon size={16} /></span>
        <div className="min-w-0">
          <p className="leading-4 font-medium break-words"><Unbroken>{lane.name}</Unbroken></p>
          <p className="mt-0.5 text-xs text-ink-2">{lane.asking ? "Sent this request" : lane.trusted ? "Number we already trust" : lane.kindLabel}</p>
        </div>
      </div>
      <label className={cn("flex items-center gap-2 text-xs leading-4 select-none max-md:min-h-10", on ? "font-medium text-risk" : "text-ink-2")}>
        <Switch.Root checked={on} onCheckedChange={onToggle} aria-label={`Thief has this: ${inLine(lane.name)}`}
          className="relative h-[18px] w-8 shrink-0 rounded-full border border-ink-3 bg-surface transition-colors data-[state=checked]:border-risk data-[state=checked]:bg-risk">
          <motion.span layout transition={spring} className={cn("absolute top-[2px] size-3 rounded-full", on ? "right-[2px] bg-surface" : "left-[2px] bg-ink-3")} />
        </Switch.Root>
        <span>Thief has this</span>
      </label>
    </div>
  );
}

/** Flips like a card when what it says changes. */
function Flip({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={id} initial={{ rotateX: -80, opacity: 0.2 }} animate={{ rotateX: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.04 } }} transition={spring} style={{ transformPerspective: 500 }} className={className}>{children}</motion.div>
    </AnimatePresence>
  );
}

function Chip({ placed: { item, span, also, slot }, sim, data }: { placed: Placed; sim: ThiefResult | null; data: BenchCase }) {
  const Icon = EVIDENCE_ICON[item.kind];
  const counted = data.ruling.counted.includes(item.id);
  const why = data.ruling.ignored.find((i) => i.id === item.id)?.why;
  const isRequest = item.factKey !== data.claim.factKey && ["email", "attachment", "portal_entry"].includes(item.kind);
  const faked = sim?.faked.includes(item.id);
  const silent = sim && !faked && item.result === "confirmed" && needsTrustedCall(data.claim.kind);
  const state = faked ? "faked" : silent ? "silent" : item.result === "denied" ? "denied" : item.result === "nothing" ? "nothing" : counted ? "counted" : "ignored";
  const line = {
    faked: "The thief can fake this", silent: "Would not back a lie", denied: counted ? "Said no" : `Said no. ${why ?? ""}`,
    nothing: "Nothing was found", counted: "Counts", ignored: isRequest ? "This is the request, not proof of it" : `Does not count. ${why ?? ""}`,
  }[state];
  const StateIcon = { faked: HatGlasses, silent: CircleDashed, denied: X, nothing: CircleDashed, counted: Check, ignored: CircleDashed }[state];
  const tone = { faked: "text-risk", silent: "text-ink-3", denied: "text-bad", nothing: "text-ink-3", counted: "text-ok", ignored: isRequest ? "text-ink-3" : "text-warn" }[state];
  const box = {
    faked: "border-risk", silent: "border-dashed border-line-strong", denied: "border-bad", nothing: "border-dashed border-line-strong",
    counted: "border-line-strong", ignored: "border-dashed border-line-strong",
  }[state];
  return (
    <Flip id={state} className={cn("rounded-lg border bg-surface px-3 py-2.5", box, slot && "border-2")}>
      <p className={cn("flex items-start gap-1.5 leading-[18px]", (state === "silent" || state === "nothing") && "text-ink-2")}><Icon size={14} className="mt-0.5 text-ink-3" /><span className="min-w-0 break-words">{item.label}</span></p>
      {item.detail && <p className="mt-0.5 line-clamp-2 text-xs break-words text-ink-3">{item.detail}</p>}
      <p className={cn("mt-1 flex items-start gap-1.5 text-xs", tone)}><StateIcon size={14} className="mt-px" /><span className="min-w-0">{line}</span></p>
      {span > 1 && <p className="mt-1 hidden border-t border-line pt-1 text-xs text-ink-3 @min-[640px]:block">{span === 2 ? "Either one" : "Any one"} of these parties could fake this alone</p>}
      {also.length > 0 && <p className={cn("mt-1 border-t border-line pt-1 text-xs text-ink-3")}>Could also be faked by {also.map(inLine).join(", ")}</p>}
    </Flip>
  );
}

/** The one piece of proof we have to go and get. Empty until someone does. */
function Slot({ bench, sim, onLogCall }: { bench: Bench; sim: ThiefResult | null; onLogCall?: () => void }) {
  const c = bench.slotContact!;
  const state = !sim ? "empty" : sim.faked.includes(IMAGINED_CALL_ID) ? "faked" : "no";
  const text = { empty: "Call this number", faked: "The thief answers and says yes", no: "We call, and hear no" }[state];
  const Icon = { empty: PhoneCall, faked: HatGlasses, no: PhoneOff }[state];
  return (
    <Flip id={state} className={cn("rounded-lg border-2 border-dashed px-3 py-2.5", state === "faked" ? "border-risk bg-surface" : state === "no" ? "border-ok bg-surface" : "border-ink-3 bg-surface/60")}>
      <p className={cn("flex items-start gap-1.5 leading-[18px]", state === "faked" ? "text-risk" : state === "no" ? "text-ok" : "text-ink")}><Icon size={14} className="mt-0.5" /><span>{text}</span></p>
      <p className="num mt-1">{phone(c.value)}</p>
      <p className="text-xs text-ink-3">On file since {dayYear(c.validFrom)}</p>
      {state === "empty" && onLogCall && <Button size="sm" onClick={onLogCall} className="mt-2 w-full">Call them</Button>}
    </Flip>
  );
}
