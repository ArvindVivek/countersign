"use client";
import { Check, CircleDashed, HatGlasses, PhoneCall, X, type LucideIcon } from "lucide-react";
import { needsTrustedCall } from "@/core/settle";
import { partyKey } from "@/core/party";
import type { Evidence, EvidenceKind, ThiefResult } from "@/core/types";
import { Unbroken } from "@/ui/kit/bits";
import { Seal } from "@/ui/kit/seal";
import { cn, phone } from "@/ui/lib/format";
import { EVIDENCE_ICON, PARTY, TONE_TEXT, partyKind, rulingLook } from "@/ui/lib/meta";
import { Pulse, Wires, type Point } from "@/ui/live/wire";
import { inLine, type Bench, type BenchCase } from "./lanes";

const NAME: Record<EvidenceKind, string> = {
  email: "Email", attachment: "Attached file", portal_entry: "Portal entry", phone_call: "Phone call", purchase_order: "Order", receipt: "Work confirmed", payment_history: "Past payments",
  contract: "Contract", receipt_check: "Money check", listing: "Number we found",
};
/** Where the three columns end and start, in percent of the picture. The wires run in the gaps. */
const COL = { itemEnd: 29, partyStart: 39, partyEnd: 70, seal: 85 };
const ROW = 72;

interface Props { bench: Bench; sim: ThiefResult | null; held: string[]; toggle: (k: string) => void; onLogCall?: () => void; data: BenchCase }

/** What we were shown, who could have faked it, and how many separate parties that leaves. */
export function ProofFlow({ bench, sim, held, toggle, onLogCall, data }: Props) {
  const lanes = bench.lanes, slot = bench.slotLane !== null && !bench.slotFilled ? bench.slotContact : null;
  // Items sit near the party that could have faked them, so the wires cross as little as possible.
  const items = [...data.evidence].filter((e) => e.forgers.length).sort((a, b) => laneOf(bench, a) - laneOf(bench, b));
  const rows = items.length + (slot ? 1 : 0), height = Math.max(rows, lanes.length, 2) * ROW + 12;
  const itemY = (i: number) => ((i + 0.5) / rows) * 100, laneY = (i: number) => ((i + 0.5) / lanes.length) * 100;
  const ruling = sim?.ruling ?? data.ruling, real = rulingLook(data.ruling), off = !sim && real.label === "Not checked";
  const backing = off ? [] : ruling.forgerGroup.map(partyKey).slice(0, 2);
  const halves = [0, 1].map((i) => { const p = ruling.forgerGroup[i]; return off || i >= Math.min(2, ruling.fewestForgers) ? null : sim ? "text-risk" : p ? PARTY[partyKind(p)].text : TONE_TEXT[real.tone]; });
  const tone = sim ? (sim.moneyMoves ? "risk" : "ok") : real.tone, Icon = sim ? (sim.moneyMoves ? HatGlasses : Check) : real.icon;

  const links = items.flatMap((e, i) => {
    const s = look(e, sim, data);
    return [...new Set(e.forgers.map(partyKey))].map((k) => lanes.findIndex((l) => l.key === k)).filter((l) => l >= 0)
      .map((l) => ({ id: `${e.id}-${l}`, from: [COL.itemEnd, itemY(i)] as Point, to: [COL.partyStart, laneY(l)] as Point, lane: lanes[l], live: s.live }));
  });
  const ends = lanes.map((l, i) => ({ l, from: [COL.partyEnd, laneY(i)] as Point, to: [COL.seal, 50] as Point, on: backing.includes(l.key) }));
  const color = (key: string, party: Bench["lanes"][number]["party"]) => (held.includes(key) ? { text: "text-risk", bg: "bg-risk" } : PARTY[partyKind(party)]);

  return (
    <div className="@container"><div className="card dots relative overflow-hidden p-3 @min-[660px]:p-5">
      <div className="relative" style={{ height }}>
        <Wires wires={[
          ...links.map((w) => ({ from: w.from, to: w.to, dashed: !w.live, className: w.live ? color(w.lane.key, w.lane.party).text : "text-line-strong" })),
          ...ends.map((w) => ({ from: w.from, to: w.to, dashed: !w.on, className: w.on ? color(w.l.key, w.l.party).text : "text-line-strong" })),
          ...(slot ? [{ from: [COL.itemEnd, itemY(rows - 1)] as Point, to: [COL.partyStart, laneY(bench.slotLane!)] as Point, dashed: true, className: "text-phone" }] : []),
        ]} />
        {links.filter((w) => w.live).map((w, i) => { const c = color(w.lane.key, w.lane.party); return <Pulse key={w.id} from={w.from} to={w.to} className={cn(c.bg, c.text)} seconds={0.9} delay={i * 0.35} every={3.6} />; })}
        {ends.filter((w) => w.on).map((w, i) => { const c = color(w.l.key, w.l.party); return <Pulse key={w.l.key} from={w.from} to={w.to} className={cn(c.bg, c.text)} seconds={0.9} delay={1 + i * 0.35} every={3.6} />; })}

        <ul aria-label="What we were shown" className="absolute inset-y-0 left-0" style={{ width: `${COL.itemEnd}%` }}>
          {items.map((e, i) => { const s = look(e, sim, data), K = EVIDENCE_ICON[e.kind]; return (
            <li key={e.id} title={e.label} className={cn("absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 rounded-xl border bg-surface px-2 py-1.5 @min-[660px]:gap-3 @min-[660px]:px-3 @min-[660px]:py-2", s.box)} style={{ top: `${itemY(i)}%` }}>
              <K size={18} className="text-ink-2 @max-[660px]:hidden" />
              <span className="min-w-0 leading-4"><span className="block font-medium @max-[660px]:text-xs">{NAME[e.kind]}</span><span className={cn("mt-0.5 flex items-center gap-1 text-xs leading-4", s.tone)}><s.icon size={12} className="@max-[660px]:hidden" />{s.word}</span></span>
            </li>); })}
          {slot && (
            <li className="absolute inset-x-0 -translate-y-1/2" style={{ top: `${itemY(rows - 1)}%` }}>
              <button disabled={!onLogCall} onClick={onLogCall} className="flex w-full items-center gap-2 rounded-xl border-2 border-dashed border-phone bg-phone-soft px-1.5 py-1.5 text-left transition-transform enabled:hover:scale-[1.03] @min-[660px]:gap-3 @min-[660px]:px-3 @min-[660px]:py-2"><PhoneCall size={18} className="animate-pulse text-phone @max-[660px]:hidden" /><span className="min-w-0 leading-4"><span className="block font-medium @max-[660px]:text-xs">No call yet</span><span className="block text-xs leading-4 text-phone @max-[400px]:text-[11px] @max-[400px]:tracking-tight"><Unbroken>{phone(slot.value)}</Unbroken></span></span></button>
            </li>
          )}
        </ul>

        <ul aria-label="Who could have faked it" className="absolute inset-y-0" style={{ left: `${COL.partyStart}%`, width: `${COL.partyEnd - COL.partyStart}%` }}>
          {lanes.map((l, i) => { const p = PARTY[partyKind(l.party)], on = held.includes(l.key); return (
            <li key={l.key} className="absolute inset-x-0 -translate-y-1/2" style={{ top: `${laneY(i)}%` }}>
              <button aria-pressed={on} aria-label={`What if the thief had this: ${inLine(l.name)}`} onClick={() => toggle(l.key)} className={cn("group flex min-h-12 w-full items-center gap-2 rounded-2xl border bg-surface p-1.5 text-left transition-all hover:scale-[1.02] @min-[660px]:gap-3 @min-[660px]:p-2", on ? "border-risk bg-risk-soft" : "border-line-strong")}>
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl transition-colors @max-[660px]:hidden", on ? "bg-risk text-surface" : cn(p.soft, p.text))}>{on ? <HatGlasses size={18} /> : <p.icon size={18} />}</span>
                <span className="min-w-0 leading-4"><span className="line-clamp-3 font-medium @max-[660px]:text-xs"><Unbroken>{l.name.split(",")[0]}</Unbroken></span><span className={cn("block text-xs leading-4 @max-[660px]:hidden", on ? "text-risk" : "text-ink-3")}>{on ? "The thief has this" : l.asking ? "Sent this request" : l.trusted ? "We already trust it" : l.kindLabel}</span></span>
              </button>
            </li>); })}
        </ul>

        <div className="absolute top-1/2 right-0 grid -translate-y-1/2 place-items-center" style={{ width: `${100 - COL.seal + 1}%` }}>
          <Seal halves={halves} tone={tone} size={104} className="@max-[660px]:hidden"><Icon size={24} /></Seal>
          <Seal halves={halves} tone={tone} size={54} className="@min-[660px]:hidden"><Icon size={14} /></Seal>
          <p className="mt-2 text-center font-medium @max-[660px]:text-xs">{off ? "Not checked" : `${Math.min(2, ruling.fewestForgers)} of 2`}</p>
        </div>
      </div>
    </div></div>
  );
}

const laneOf = (b: Bench, e: Evidence) => { const at = e.forgers.map((f) => b.lanes.findIndex((l) => l.key === partyKey(f))); return at.reduce((a, x) => a + x, 0) / at.length; };

function look(e: Evidence, sim: ThiefResult | null, data: BenchCase): { word: string; icon: LucideIcon; tone: string; box: string; live: boolean } {
  const quiet = "border-dashed border-line-strong";
  if (sim?.faked.includes(e.id)) return { word: "Faked", icon: HatGlasses, tone: "text-risk", box: "border-risk", live: true };
  if (sim && e.result === "confirmed" && needsTrustedCall(data.claim.kind)) return { word: "Backs no lie", icon: CircleDashed, tone: "text-ink-3", box: quiet, live: false };
  if (e.result === "denied") return { word: "Said no", icon: X, tone: "text-bad", box: "border-bad", live: true };
  if (e.result === "nothing") return { word: "Found nothing", icon: CircleDashed, tone: "text-ink-3", box: quiet, live: false };
  if (data.ruling.counted.includes(e.id)) return { word: "Counts", icon: Check, tone: "text-ok", box: "border-line-strong", live: true };
  return { word: "Doesn’t count", icon: CircleDashed, tone: "text-warn", box: quiet, live: false };
}
