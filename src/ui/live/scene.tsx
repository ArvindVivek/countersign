"use client";
import { ArrowLeftRight, Banknote, Bot, Building2, Check, CircleDashed, FileText, Gavel, HatGlasses, Landmark, Lock, OctagonX, Phone, ScanSearch, Search, ShieldCheck, Siren, Ticket, TriangleAlert, UserRound, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import type { LiveEvent } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { Seal } from "@/ui/kit/seal";
import { cn, money, phone } from "@/ui/lib/format";
import { KIND, PARTY, RULING, TONE_TEXT, noTicketId, partyKind, toolName } from "@/ui/lib/meta";
import { CallCard } from "./call";
import { NODES } from "./map";
import { nodeOf, noteOf, sceneOf } from "./script";

const spring = { type: "spring", stiffness: 380, damping: 30 } as const;
const inUp = (i = 0) => ({ initial: { opacity: 0, y: 14, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { ...spring, delay: i } });

/** The big card on the stage. One picture for what is happening right now. */
export function Scene({ events, at, speed }: { events: LiveEvent[]; at: number; speed: number }) {
  const e = events[at];
  if (!e) return <Waiting />;
  const id = sceneOf(e);
  // Checks pile up on one card; every other picture is its own.
  const start = id === "checks" ? firstOfRun(events, at) : at;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={`${id}-${events[start].id}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12, transition: { duration: 0.12 } }} transition={spring} className="relative grid w-full place-items-center">
        {id === "mail" ? <Mail e={e} /> : id === "checks" ? <Checks list={events.slice(start, at + 1)} /> : id === "call" ? <CallCard call={e.call!} live speed={speed} /> : id === "ruling" ? <RulingScene e={e} />
          : id === "think" ? <Think e={e} /> : id === "plan" ? <Plan e={e} /> : id === "ticket" ? <TicketScene e={e} /> : id === "money" ? <Money e={e} unproven={unproven(events, at)} />
          : id === "gate" ? <GateScene e={e} /> : id === "unwind" ? <Unwind e={e} /> : id === "person" ? <Person e={e} /> : <Note e={e} />}
      </motion.div>
    </AnimatePresence>
  );
}
const firstOfRun = (events: LiveEvent[], at: number) => { let i = at; while (i > 0 && sceneOf(events[i - 1]) === "checks" && events[i - 1].caseNumber === events[at].caseNumber) i--; return i; };
/** True when the money left while the rule was off. */
const unproven = (events: LiveEvent[], at: number) => events.slice(0, at).some((x) => x.type === "rule_skipped" && x.caseNumber === events[at].caseNumber);

export const Waiting = () => (
  <div className="grid place-items-center gap-4 text-ink-2">
    <span className="relative grid size-20 place-items-center rounded-full border border-line-strong"><i aria-hidden className="absolute inset-0 animate-ring rounded-full border border-accent-ink" /><Bot size={30} className="text-accent-ink" /></span>
    <p>The agents are starting.</p>
  </div>
);

const Big = ({ children }: { children: ReactNode }) => <p className="max-w-[34ch] text-center text-xl font-semibold tracking-tight text-balance">{children}</p>;

/** The email, with a light that reads it and the facts it hands over. */
function Mail({ e }: { e: LiveEvent }) {
  const m = e.mail!, r = m.read, old = e.type === "story";
  const quotes = (r?.quotes ?? []).map((q) => q.quote).filter((q) => q.length > 3);
  const facts: [LucideIcon, string, string][] = !r || r.kind === "none" ? [] : [
    [KIND[r.kind].icon, KIND[r.kind].label, "text-reader"],
    ...(r.amountCents ? [[Banknote, money(r.amountCents), "text-reader"] as [LucideIcon, string, string]] : []),
    ...(r.accountLast4 ? [[Landmark, `${r.bankName ? `${r.bankName}, ` : ""}ending ${r.accountLast4}`, "text-reader"] as [LucideIcon, string, string]] : []),
    ...(r.newPhone ? [[Phone, phone(r.newPhone), "text-reader"] as [LucideIcon, string, string]] : []),
    ...(r.plantedInstruction ? [[TriangleAlert, "Tries to give us orders", "text-warn"] as [LucideIcon, string, string]] : []),
  ];
  return (
    <div className="grid w-full max-w-[760px] items-center gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
      <article className="relative max-h-[300px] overflow-hidden rounded-2xl border border-line-strong bg-raised p-5 max-sm:max-h-[220px] max-sm:p-4">
        <i aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-14 -translate-y-full animate-scan border-b-2 border-reader bg-linear-to-t from-reader/25 to-transparent" />
        <p className="flex items-center gap-2.5"><Avatar person={{ name: m.fromName, hue: 250 }} size={30} /><span className="min-w-0"><span className="block truncate font-semibold">{m.fromName}</span><span className="block truncate text-xs text-mailbox">{m.fromAddr}</span></span></p>
        <h3 className="mt-3 truncate text-base font-semibold">{m.subject}</h3>
        <p className="mt-1.5 whitespace-pre-line text-ink-2">{lit(m.body.replace(/\n{2,}/g, "\n"), quotes)}</p>
        <i aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-linear-to-t from-raised to-transparent" />
      </article>
      <ul className="flex flex-wrap gap-2 md:grid">
        {facts.map(([Icon, text, tone], i) => <motion.li key={text} initial={{ opacity: 0, x: -40, scale: 0.8 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ ...spring, delay: 0.7 + i * 0.4 }} className="flex items-center gap-2 rounded-xl border border-line-strong bg-raised px-3 py-2 font-medium"><Icon size={16} className={tone} />{text}</motion.li>)}
        {old && <motion.li initial={{ opacity: 0, scale: 1.8, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: -5 }} transition={{ ...spring, delay: 1.3 }} className="w-fit rounded-xl border-2 border-warn px-4 py-2 text-lg font-bold text-warn">Nobody called</motion.li>}
      </ul>
    </div>
  );
}
/** Marks the words the Reader quoted. */
function lit(body: string, quotes: string[]): ReactNode {
  let parts: (string | React.JSX.Element)[] = [body];
  quotes.forEach((q, n) => { parts = parts.flatMap((p, i): (string | React.JSX.Element)[] => { if (typeof p !== "string" || !p.includes(q)) return [p]; const [a, ...b] = p.split(q); return [a, <mark key={`${n}-${i}`} className="rounded-sm bg-reader/20 text-ink">{q}</mark>, b.join(q)]; }); });
  return parts;
}

function Checks({ list }: { list: LiveEvent[] }) {
  return (
    <div className="w-full max-w-[560px]">
      <p className="mb-3 flex items-center justify-center gap-2 text-ink-2"><ScanSearch size={16} />Looking in our own records</p>
      <ul className="grid gap-2">
        {list.slice(-4).map((e) => { const warn = e.type === "signal" && e.title.startsWith("Warning"), none = /^(No |Never|Nothing|Nobody)/.test(e.title); return (
          <motion.li layout key={e.id} {...inUp()} className="flex items-start gap-3 rounded-xl border border-line-strong bg-raised px-4 py-3 text-base">
            {warn ? <TriangleAlert size={18} className="mt-px text-warn" /> : none ? <CircleDashed size={18} className="mt-px text-ink-3" /> : <Check size={18} className="mt-px text-ok" />}<span className="line-clamp-2 min-w-0">{e.title}</span>
          </motion.li>); })}
      </ul>
    </div>
  );
}

const Orb = ({ icon: Icon, tone, bg }: { icon: LucideIcon; tone: string; bg: string }) => (
  <span className={cn("relative grid size-24 place-items-center rounded-full", tone)}>
    <i aria-hidden className={cn("absolute inset-0 rounded-full opacity-20 blur-xl", bg)} />
    <i aria-hidden className="absolute inset-0 animate-orbit rounded-full [background:conic-gradient(transparent_40%,currentColor)] [mask:radial-gradient(closest-side,transparent_92%,#000_94%)]" />
    <Icon size={36} />
  </span>
);
const Think = ({ e }: { e: LiveEvent }) => {
  const [guess, check] = e.title.split(". ");
  return <div className="grid place-items-center gap-5"><Orb icon={Search} tone="text-investigator" bg="bg-investigator" /><Big>{guess}</Big>{check && <motion.p {...inUp(0.5)} className="text-base text-ink-2">{check}</motion.p>}</div>;
};

function RulingScene({ e }: { e: LiveEvent }) {
  const r = e.ruling!, R = RULING[r.ruling], halves = [0, 1].map((i) => (i < r.have ? (r.parties[i] ? PARTY[partyKind(r.parties[i])].text : TONE_TEXT[R.tone]) : null));
  return (
    <div className="grid place-items-center gap-4">
      <motion.div initial={{ scale: 0.6, rotate: -18, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 160, damping: 16 }}><Seal halves={halves} tone={R.tone} size={168}><R.icon size={38} /></Seal></motion.div>
      <motion.p {...inUp(0.35)} className={cn("text-3xl font-semibold tracking-tight", TONE_TEXT[R.tone])}>{R.label}</motion.p>
      <motion.p {...inUp(0.6)} className="max-w-[48ch] text-center text-base text-balance text-ink-2">{r.reason}</motion.p>
    </div>
  );
}

function Plan({ e }: { e: LiveEvent }) {
  const [what, ...why] = e.title.split(". ");
  return <div className="grid place-items-center gap-5"><Orb icon={Gavel} tone="text-planner" bg="bg-planner" /><Big>{what}</Big>{why.length > 0 && <motion.p {...inUp(0.4)} className="line-clamp-3 max-w-[48ch] text-center text-base text-ink-2">{why.join(". ")}</motion.p>}</div>;
}

const TicketScene = ({ e }: { e: LiveEvent }) => {
  const [, amount, last4] = /(\$[\d,.]+) to the account ending (\d+)/.exec(e.title) ?? [];
  return (
    <motion.div initial={{ y: -60, rotate: -14, opacity: 0 }} animate={{ y: 0, rotate: -4, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 15 }} className="relative w-[280px] rounded-2xl border border-accent-ink/50 bg-linear-to-br from-accent-soft to-surface p-6">
      <Ticket size={24} className="text-accent-ink" /><p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{amount ?? "One payment"}</p>
      <p className="mt-3 flex justify-between border-t border-dashed border-line-strong pt-3 text-base text-ink-2"><span>{last4 ? `Account ${last4}` : "One account"}</span><span>Used once</span></p>
    </motion.div>
  );
};

/** The bill crosses from us to the bank it goes to. */
function Money({ e, unproven }: { e: LiveEvent; unproven: boolean }) {
  const m = e.money!, tone = unproven ? "text-risk" : "text-ok";
  return (
    <div className="w-full max-w-[560px]">
      <div className="relative flex items-center justify-between">
        <span className="grid size-18 place-items-center rounded-2xl border border-line-strong bg-raised"><Building2 size={30} /></span>
        <i aria-hidden className={cn("absolute inset-x-20 top-1/2 h-0.5 opacity-40", unproven ? "bg-risk" : "bg-ok")} />
        {[0, 1, 2].map((i) => <motion.span key={i} aria-hidden initial={{ left: "12%", opacity: 0 }} animate={{ left: ["12%", "78%"], opacity: [0, 1, 1, 0] }} transition={{ duration: 1, delay: 0.25 + i * 0.28, ease: "easeInOut" }} className={cn("absolute top-1/2 grid h-8 w-13 -translate-y-1/2 place-items-center rounded-md border border-current bg-surface", tone)}><Banknote size={18} /></motion.span>)}
        <motion.span initial={{ scale: 1 }} animate={{ scale: [1, 1.12, 1] }} transition={{ delay: 1.4, duration: 0.4 }} className={cn("grid size-18 place-items-center rounded-2xl border border-current bg-raised", tone)}>{unproven ? <HatGlasses size={30} /> : <Landmark size={30} />}</motion.span>
      </div>
      <p className={cn("mt-6 text-center text-3xl font-semibold tracking-tight tabular-nums", tone)}>{money(m.cents)}</p>
      <p className="mt-1 text-center text-base text-ink-2">{m.bankName}, account ending {m.last4}{unproven && ". Nobody proved it."}</p>
    </div>
  );
}

/** The agent tries, and the gate lets it through or throws it back. */
export function GateScene({ e, idle }: { e: LiveEvent; idle?: boolean }) {
  const g = e.gate!, ok = g.decision === "allowed";
  return (
    <div className="w-full max-w-[560px]">
      <div className="relative flex items-center justify-between">
        <span className="z-10 grid size-16 place-items-center rounded-2xl border border-line-strong bg-raised sm:size-18"><Bot size={30} className={ok ? "text-accent-ink" : "text-risk"} /></span>
        <i aria-hidden className="absolute inset-x-18 top-1/2 border-t border-dashed border-line-strong" />
        {!idle && <motion.i key={e.id} aria-hidden initial={{ left: "14%", opacity: 0 }} animate={ok ? { left: ["14%", "46%", "84%"], opacity: [0, 1, 1] } : { left: ["14%", "42%", "26%"], opacity: [0, 1, 0], top: ["50%", "50%", "95%"] }} transition={{ duration: 1, ease: "easeInOut" }} className={cn("absolute top-1/2 size-4 -translate-y-1/2 rounded-full", ok ? "bg-ok shadow-[0_0_20px_4px_var(--c-ok)]" : "bg-bad shadow-[0_0_20px_4px_var(--c-bad)]")} />}
        <motion.span key={`g${e.id}`} animate={ok ? { scale: [1, 1.06, 1] } : { x: [0, 7, -6, 4, 0] }} transition={{ delay: 0.5, duration: 0.42 }} className={cn("z-10 grid h-32 w-14 place-items-center rounded-2xl border-2 bg-raised", idle ? "border-line-strong text-ink-2" : ok ? "border-ok/60 text-ok" : "border-bad/70 text-bad")}>{ok ? <Lock size={22} /> : <OctagonX size={24} />}</motion.span>
        <span className="z-10 grid size-16 place-items-center rounded-2xl border border-line-strong bg-raised sm:size-18"><Landmark size={30} className="text-ink-2" /></span>
      </div>
      {idle ? <p className="mt-5 grid grid-cols-3 text-xs text-ink-3"><span>The agent</span><span className="text-center">The gate</span><span className="text-right">The bank</span></p> : <motion.p key={`t${e.id}`} {...inUp(0.45)} className="mt-5 text-center"><span className={cn("block text-xl font-semibold tracking-tight", ok ? "text-ok" : "text-bad")}>{toolName(g.tool)}: {ok ? "allowed" : "refused"}</span><span className="mx-auto mt-1 line-clamp-2 block max-w-[48ch] text-base text-ink-2">{noTicketId(g.message)}</span></motion.p>}
    </div>
  );
}

/** Pull out the lie, and what stood on it falls. */
function Unwind({ e }: { e: LiveEvent }) {
  const u = e.unwind!, items = u.items.slice(0, 5);
  const icon = { fact: FileText, contact: UserRound, account: Landmark, payment: Banknote } as const;
  return (
    <div className="grid w-full max-w-[560px] place-items-center">
      <motion.p animate={{ x: [0, -7, 6, -3, 0] }} transition={{ delay: 0.3, duration: 0.4 }} className="flex max-w-full items-center gap-2 rounded-xl border-2 border-bad bg-bad-soft px-4 py-2.5 text-base font-semibold text-bad"><X size={18} /><span className="min-w-0">{u.root}</span></motion.p>
      <ul className="w-full">
        {items.map((i, n) => { const Icon = icon[i.kind]; return (
          <motion.li key={n} initial={{ opacity: 0, y: -18 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.6 + n * 0.5 }} className="flex flex-col items-center">
            <i aria-hidden className="h-5 w-px bg-bad/60" />
            <motion.span initial={{ rotate: 0 }} animate={{ rotate: n % 2 ? 1.6 : -1.6 }} transition={{ delay: 0.9 + n * 0.5 }} className="flex max-w-full items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 py-2 text-ink-2"><Icon size={16} className="text-bad" /><s className="truncate">{i.label}</s></motion.span>
          </motion.li>); })}
      </ul>
    </div>
  );
}

const Person = ({ e }: { e: LiveEvent }) => (
  <div className="grid place-items-center gap-5">
    <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={spring}>{e.person ? <Avatar person={e.person} size={88} /> : <span className="grid size-22 place-items-center rounded-full border-2 border-dashed border-employee text-employee"><UserRound size={36} /></span>}</motion.span>
    <Big>{e.type === "setting" && e.person ? `${e.person.name}: ${e.title[0].toLowerCase()}${e.title.slice(1)}` : e.title}</Big>
  </div>
);

function Note({ e }: { e: LiveEvent }) {
  const n = NODES[nodeOf(e)], bad = ["rejected", "frozen", "recovery", "rule_skipped", "applied_unproven"].includes(e.type);
  const Icon = e.type === "attack" ? ShieldCheck : e.type === "recovery" || e.type === "frozen" ? Siren : e.type === "rejected" ? X : bad ? TriangleAlert : e.type === "split" ? ArrowLeftRight : n.icon ?? Check;
  return <div className="grid place-items-center gap-5"><span className={cn("grid size-22 place-items-center rounded-3xl border border-current bg-raised", bad ? "text-risk" : n.text)}><Icon size={36} /></span><Big>{noteOf(e, true)}</Big></div>;
}
