"use client";
import { Check, CircleDashed, HatGlasses, PhoneCall, PhoneOff, Undo2, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Switch } from "radix-ui";
import { useMemo, useState, type ReactNode } from "react";
import { partyKey } from "@/core/party";
import { needsTrustedCall } from "@/core/settle";
import { IMAGINED_CALL_ID, simulateThief } from "@/core/thief";
import type { Party, ThiefResult } from "@/core/types";
import { Unbroken } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { cn, dayYear, phone } from "@/ui/lib/format";
import { EVIDENCE_ICON, PARTY, TONE_SOFT, TONE_TEXT, partyKind, rulingLook, type Tone } from "@/ui/lib/meta";
import { buildBench, headline, inLine, type Bench, type BenchCase, type Lane, type Placed } from "./lanes";

const spring = { type: "spring", stiffness: 560, damping: 34, mass: 0.7 } as const;

export function ProofBench({ data, onLogCall }: { data: BenchCase; onLogCall?: () => void }) {
  const bench = useMemo(() => buildBench(data), [data]);
  const [held, setHeld] = useState<string[]>([]);
  const controlled = bench.lanes.filter((l) => held.includes(l.key));
  const sim = useMemo(() => {
    const parties = bench.lanes.filter((l) => held.includes(l.key)).map((l) => l.party);
    return parties.length ? simulateThief({ claim: data.claim, evidence: data.evidence, contacts: data.contacts, controlled: parties }) : null;
  }, [bench, held, data]);
  const toggle = (k: string) => setHeld((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  const head = headline(data, bench.lanes);
  const props = { bench, sim, held, toggle, onLogCall, data };

  return (
    <MotionConfig reducedMotion="user">
      <Banner data={data} sim={sim} controlled={controlled} callTo={bench.slotContact && phone(bench.slotContact.value)} onClear={() => setHeld([])} />
      <section aria-labelledby="bench" className="@container mt-5">
        <h2 id="bench" className="text-lg leading-6 font-semibold text-pretty">{head.lead}{head.rest && <span className="font-normal text-ink-2"> {head.rest}</span>}</h2>
        <p className="mt-0.5 mb-3 text-ink-3">Each lane is one party who could have faked what sits in it.</p>
        <Wide {...props} />
        <Narrow {...props} />
        <Threshold data={data} bench={bench} sim={sim} />
      </section>
    </MotionConfig>
  );
}

function Banner({ data, sim, controlled, callTo, onClear }: { data: BenchCase; callTo: string | null; sim: ThiefResult | null; controlled: Lane[]; onClear: () => void }) {
  const real = rulingLook(data.ruling);
  const moves = needsTrustedCall(data.claim.kind);
  const view: { tone: Tone; icon: typeof Check; title: string; text: string } = !sim
    ? { tone: real.tone, icon: real.icon, title: real.label, text: data.ruling.reason.replace(/^Not checked\. /, "") }
    : sim.moneyMoves
      ? moves
        ? { tone: "risk", icon: HatGlasses, title: "We would lose. The money would move.", text: "" }
        : { tone: "warn", icon: HatGlasses, title: "The bill would pass, but only to the account on file.", text: "" }
      : { tone: "ok", icon: Check, title: "The money would not move.", text: "" };
  const text = sim ? thiefSentence(sim, controlled, moves, callTo) : view.text;
  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-lg px-4 py-3 transition-colors duration-150", TONE_SOFT[view.tone])}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={view.title} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={spring} className={cn("mt-0.5", TONE_TEXT[view.tone])}><view.icon size={20} /></motion.span>
      </AnimatePresence>
      <div className="min-w-0 flex-1">
        <p className={cn("text-lg leading-6 font-semibold", TONE_TEXT[view.tone])}>{sim && <span className="font-normal">What if: </span>}{view.title}</p>
        <p className="text-ink">{text}</p>
      </div>
      {sim && <Button size="sm" onClick={onClear}><Undo2 size={14} />Back to the real case</Button>}
    </div>
  );
}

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

interface LayoutProps { bench: Bench; sim: ThiefResult | null; held: string[]; toggle: (k: string) => void; onLogCall?: () => void; data: BenchCase }

const covers = (p: Placed, lane: number) => p.from <= lane && lane < p.from + p.span;
const overlap = (a: Placed, b: Placed) => a.from < b.from + b.span && b.from < a.from + a.span;

/** The lowest item in a lane runs to the end of the grid, so a tall one never pushes the lane beside it apart. */
function Wide({ bench, sim, held, toggle, onLogCall, data }: LayoutProps) {
  const n = bench.lanes.length;
  return (
    <div className="quiet-scroll hidden overflow-x-auto rounded-lg border border-line @min-[460px]:block">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(132px, 1fr))`, gridTemplateRows: `auto repeat(${bench.rows}, auto) minmax(8px, 1fr)` }}>
        {bench.lanes.map((l, i) => (
          <div key={l.key} aria-hidden style={{ gridColumn: i + 1, gridRow: "1 / -1" }} className={cn("transition-colors duration-150", i > 0 && "border-l border-line", held.includes(l.key) ? "bg-risk-soft" : "bg-raised")}><i className={cn("block h-[3px] transition-colors", held.includes(l.key) ? "bg-risk" : PARTY[partyKind(l.party)].bg)} /></div>
        ))}
        {bench.lanes.map((l, i) => <div key={l.key} style={{ gridColumn: i + 1, gridRow: 1 }} className="p-2.5 pt-3 pb-1.5"><LaneHead lane={l} on={held.includes(l.key)} onToggle={() => toggle(l.key)} /></div>)}
        {bench.slotLane !== null && !bench.slotFilled && (
          <div style={{ gridColumn: bench.slotLane + 1, gridRow: bench.placed.some((p) => covers(p, bench.slotLane!)) ? 2 : "2 / -1" }} className="p-1.5 pt-1"><Slot bench={bench} sim={sim} onLogCall={onLogCall} /></div>
        )}
        {bench.placed.map((p) => (
          <div key={p.item.id} style={{ gridColumn: `${p.from + 1} / span ${p.span}`, gridRow: bench.placed.some((q) => q.row > p.row && overlap(p, q)) ? p.row + 2 : `${p.row + 2} / -1` }} className="min-w-0 p-1.5 pt-1"><Chip placed={p} sim={sim} data={data} /></div>
        ))}
      </div>
    </div>
  );
}

function Narrow({ bench, sim, held, toggle, onLogCall, data }: LayoutProps) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line @min-[460px]:hidden">
      {bench.lanes.map((l, i) => {
        const mine = bench.placed.filter((p) => p.from === i);
        const linked = bench.placed.filter((p) => p.from < i && i < p.from + p.span);
        return (
          <div key={l.key} className={cn("relative p-2.5 pl-3.5 transition-colors", held.includes(l.key) ? "bg-risk-soft" : "bg-raised")}>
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
      {/* In a narrow lane the icon goes on top, so a phone number still fits on one line. */}
      <div className="flex items-start gap-2 @min-[460px]:@max-[640px]:flex-col @min-[460px]:@max-[640px]:gap-1.5">
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", p.soft, p.text)}><p.icon size={14} /></span>
        <div className="min-w-0">
          <p className="leading-4 font-medium break-words"><Unbroken>{lane.name}</Unbroken></p>
          <p className="mt-0.5 text-xs text-ink-2">{lane.asking ? "Sent this request" : lane.trusted ? "Number we already trust" : lane.kindLabel}</p>
        </div>
      </div>
      <label className={cn("flex items-center gap-2 text-xs leading-4 select-none max-md:min-h-10", on ? "font-medium text-risk" : "text-ink-2")}>
        <Switch.Root checked={on} onCheckedChange={onToggle} aria-label={`What if the thief controls ${inLine(lane.name)}?`}
          className="relative h-[18px] w-8 shrink-0 rounded-full border border-line-strong bg-surface transition-colors data-[state=checked]:border-risk data-[state=checked]:bg-risk">
          <motion.span layout transition={spring} className={cn("absolute top-[2px] size-3 rounded-full", on ? "right-[2px] bg-surface" : "left-[2px] bg-ink-3")} />
        </Switch.Root>
        <span>{on ? "The thief controls this" : "What if the thief controls this?"}</span>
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
    <Flip id={state} className={cn("rounded-md border bg-surface px-2.5 py-2", box, slot && "border-2")}>
      <p className={cn("flex items-start gap-1.5 leading-[18px]", (state === "silent" || state === "nothing") && "text-ink-2")}><Icon size={14} className="mt-0.5 text-ink-3" /><span className="min-w-0 break-words">{item.label}</span></p>
      {item.detail && <p className="mt-0.5 line-clamp-3 text-xs break-words text-ink-3">{item.detail}</p>}
      <p className={cn("mt-1 flex items-start gap-1.5 text-xs", tone)}><StateIcon size={14} className="mt-px" /><span className="min-w-0">{line}</span></p>
      {span > 1 && <p className="mt-1 hidden border-t border-line pt-1 text-xs text-ink-3 @min-[460px]:block">{span === 2 ? "Either one" : "Any one"} of these parties could fake this alone</p>}
      {also.length > 0 && <p className={cn("mt-1 border-t border-line pt-1 text-xs text-ink-3")}>Could also be faked by {also.map(inLine).join(", ")}</p>}
    </Flip>
  );
}

/** The one piece of proof we have to go and get. Empty until someone does. */
function Slot({ bench, sim, onLogCall }: { bench: Bench; sim: ThiefResult | null; onLogCall?: () => void }) {
  const c = bench.slotContact!;
  const state = !sim ? "empty" : sim.faked.includes(IMAGINED_CALL_ID) ? "faked" : "no";
  const text = { empty: "Required: one recorded call to this number", faked: "The thief would answer, and say yes", no: "We would call here, and hear no" }[state];
  const Icon = { empty: PhoneCall, faked: HatGlasses, no: PhoneOff }[state];
  return (
    <Flip id={state} className={cn("rounded-md border-2 border-dashed px-2.5 py-2", state === "faked" ? "border-risk bg-surface" : state === "no" ? "border-ok bg-surface" : "border-ink-3 bg-surface/60")}>
      <p className={cn("flex items-start gap-1.5 leading-[18px]", state === "faked" ? "text-risk" : state === "no" ? "text-ok" : "text-ink")}><Icon size={14} className="mt-0.5" /><span>{text}</span></p>
      <p className="num mt-1">{phone(c.value)}</p>
      <p className="text-xs text-ink-3">On file since {dayYear(c.validFrom)}</p>
      {state === "empty" && onLogCall && <Button size="sm" onClick={onLogCall} className="mt-2 w-full">Log the call</Button>}
    </Flip>
  );
}

function Threshold({ data, bench, sim }: { data: BenchCase; bench: Bench; sim: ThiefResult | null }) {
  const r = sim?.ruling ?? data.ruling;
  const have = r.fewestForgers;
  const group: (Party | null)[] = [0, 1].map((i) => (i < have ? r.forgerGroup[i] ?? null : null));
  const call = data.evidence.find((e) => e.recordedCall && data.ruling.counted.includes(e.id));
  const callYes = sim ? sim.ruling.code === "proven" : call?.result === "confirmed";
  const callText = sim ? (callYes ? "faked" : "not a yes") : !call ? "not made yet" : call.result === "confirmed" ? "made, they said yes" : "made, they said no";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
      <div className="flex items-center gap-2">
        <span className="flex gap-1" aria-hidden>
          {group.map((p, i) => {
            const kind = p && PARTY[partyKind(p)];
            return (
              <span key={i} className={cn("grid h-6 w-9 place-items-center rounded-md border", i < have ? "border-line-strong bg-surface" : "border-dashed border-line-strong bg-raised")}>
                <AnimatePresence>{i < have && <motion.span key={p ? partyKey(p) : i} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={spring} className={kind ? kind.text : "text-ink"}>{kind ? <kind.icon size={14} /> : <Check size={14} />}</motion.span>}</AnimatePresence>
              </span>
            );
          })}
        </span>
        <span><span className="font-medium">2 separate parties needed.</span> <span className={sim || have >= 2 ? "text-ink-2" : "text-warn"}>{sim ? `The thief’s version has ${have}.` : `We have ${have}.`}</span></span>
      </div>
      {bench.slotLane !== null && (
        <div className="flex items-center gap-2">
          <span aria-hidden className={cn("grid h-6 w-9 place-items-center rounded-md border", call && !sim ? "border-line-strong bg-surface" : "border-dashed border-line-strong bg-raised")}>
            {(call || sim) && (callYes ? <Check size={14} className={sim ? "text-risk" : "text-ok"} /> : <X size={14} className="text-bad" />)}
          </span>
          <span><span className="font-medium">1 call to a number we trust.</span> <span className={callYes && !sim ? "text-ink-2" : "text-warn"}>{callText[0].toUpperCase() + callText.slice(1)}.</span></span>
        </div>
      )}
    </div>
  );
}
