"use client";
import { MotionConfig, animate, motion, useInView, useReducedMotion } from "motion/react";
import { Bot, Building2, Check, FileText, HatGlasses, Landmark, Lock, Mail, Phone, PhoneOff, Ticket, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { SealMark } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import { Pulse, Wires, type Point } from "@/ui/live/wire";

const chip = "glass flex items-center gap-2 rounded-xl border border-line-strong px-3 py-2 text-[13px]";
/** Every picture runs on a loop of this many seconds. */
const loop = (seconds: number, times?: number[]) => ({ duration: seconds, times, repeat: Infinity, ease: "easeInOut" as const });

type Moving = ComponentProps<typeof motion.span>;
/** A part that moves forever, and stands still for a person who asks for less motion. */
const looping = (tag: "span" | "div" | "b" | "i") => {
  const Tag = motion[tag] as typeof motion.span;
  return function Looping({ animate, ...rest }: Moving) { const still = useReducedMotion(); return <Tag animate={still ? undefined : animate} {...rest} />; };
};
const Loop = { span: looping("span"), div: looping("div"), b: looping("b"), i: looping("i") };

const DOCS = [["Email", Mail], ["Bank letter", FileText], ["Invoice", FileText], ["Reply", Mail], ["Signature", Mail]] as const;
/** Five papers run into one mailbox and come out as one. */
export const Funnel = () => {
  const y = (i: number) => 10 + i * 20, end: Point = [80, 50];
  return (
    <div className="relative h-[190px] w-full max-w-[600px]">
      <Wires wires={DOCS.map((_, i) => ({ from: [22, y(i)], to: end, className: "text-mailbox/45" }))} />
      {DOCS.map((_, i) => <Pulse key={i} from={[22, y(i)]} to={end} className="bg-mailbox text-mailbox" seconds={1.3} delay={i * 0.32} every={3.2} />)}
      {DOCS.map(([name, Icon], i) => <span key={name} className="absolute left-0 flex h-[30px] w-[130px] -translate-y-1/2 items-center gap-2 rounded-xl border border-line-strong bg-raised px-3 text-[13px] whitespace-nowrap max-sm:w-[112px]" style={{ top: `${y(i)}%` }}><Icon size={14} className="text-mailbox" />{name}</span>)}
      <Loop.span animate={{ scale: [1, 1.07, 1] }} transition={loop(1.6)} className="absolute top-1/2 right-0 -mt-[52px] grid size-[104px] place-items-center rounded-full border border-mailbox/50 bg-mailbox-soft shadow-[0_0_60px_-8px_var(--c-mailbox)] max-sm:-mt-[42px] max-sm:size-[84px]"><b className="text-[40px] leading-none font-semibold text-mailbox">1</b></Loop.span>
    </div>
  );
};

/** The number in the email is thrown out. The one in the contract rings. */
export const Dial = () => (
  <div className="grid w-full max-w-[250px] gap-4">
    <Loop.span animate={{ x: [0, -5, 5, -3, 0, 0], opacity: [1, 1, 1, 0.55, 0.55, 1] }} transition={loop(4, [0, 0.06, 0.12, 0.18, 0.85, 1])} className={cn(chip, "text-ink-3")}><PhoneOff size={15} className="text-bad" /><s>(555) 555-0199</s><X size={15} className="ml-auto text-bad" /></Loop.span>
    <span className={cn(chip, "relative border-phone/50 bg-phone-soft py-3 text-[15px] font-medium shadow-[0_0_50px_-12px_var(--c-phone)]")}>
      <span className="relative mr-1.5 grid size-7 shrink-0 place-items-center"><i className="absolute inset-0 animate-ring rounded-full border border-phone" /><Loop.i animate={{ rotate: [0, -16, 14, -10, 8, 0, 0] }} transition={loop(1.8, [0, 0.1, 0.2, 0.3, 0.4, 0.5, 1])}><Phone size={16} className="text-phone" /></Loop.i></span>(555) 555-0100<Check size={16} className="ml-auto text-phone" /></span>
  </div>
);

/** The ticket is stamped once and can never be used again. */
export const TicketArt = () => (
  <Loop.div animate={{ rotate: [-6, -6, -3, -6], y: [0, 0, 4, 0] }} transition={loop(4.4, [0, 0.42, 0.48, 0.6])} className="relative w-[230px] shrink-0 rounded-2xl border border-accent-ink/40 bg-linear-to-br from-accent-soft to-surface p-4 shadow-[0_24px_50px_-20px_#000] md:max-lg:scale-[0.78]">
    <span className="flex items-center justify-between text-accent-ink"><Ticket size={18} /><SealMark ruling="proven" size={20} /></span>
    <p className="mt-3 text-[26px] leading-8 font-semibold tracking-tight">$48,200.00</p>
    <p className="mt-2 flex justify-between border-t border-dashed border-line-strong pt-2.5 text-ink-2"><span>Account 0142</span><span>1 use</span></p>
    <Loop.b animate={{ scale: [2.4, 2.4, 1, 1, 1], opacity: [0, 0, 1, 1, 0] }} transition={loop(4.4, [0, 0.4, 0.48, 0.92, 1])} className="absolute top-9 right-4 -rotate-12 rounded-lg border-2 border-ok px-2.5 py-0.5 text-[17px] text-ok">USED</Loop.b>
    <i className="absolute bottom-8 -left-2 size-4 rounded-full bg-surface" /><i className="absolute -right-2 bottom-8 size-4 rounded-full bg-surface" />
  </Loop.div>
);

const Box = ({ icon: Icon, className }: { icon: LucideIcon; className: string }) => <span className="absolute top-1/2 grid size-16 -translate-1/2 place-items-center rounded-2xl border border-line-strong bg-raised" style={{ left: className === "text-ok" ? "92%" : "8%" }}><Icon size={26} className={className} /></span>;
/** The agent's try stops at the gate. What the rule clears goes through. */
export const Wall = () => (
  <div className="relative h-[180px] w-full max-w-[560px]">
    <Wires wires={[{ from: [14, 50], to: [45, 50], className: "text-accent-ink/40" }, { from: [55, 50], to: [86, 50], dashed: true }, { from: [45, 50], to: [22, 96], dashed: true, className: "text-bad/30" }]} />
    <Pulse from={[14, 50]} to={[45, 50]} className="bg-accent-ink text-accent-ink" seconds={1} every={5} /><Pulse from={[45, 50]} to={[22, 96]} className="bg-bad text-bad" seconds={0.7} delay={0.95} every={5} />
    <Pulse from={[14, 50]} to={[45, 50]} className="bg-accent-ink text-accent-ink" seconds={1} delay={2.4} every={5} /><Pulse from={[55, 50]} to={[86, 50]} className="bg-ok text-ok" seconds={0.9} delay={3.6} every={5} />
    <Box icon={Bot} className="text-accent-ink" /><Box icon={Landmark} className="text-ok" />
    <Loop.span animate={{ color: ["#f1f3f6", "#f78f86", "#f78f86", "#f1f3f6", "#62d2a2", "#62d2a2", "#f1f3f6"], x: [0, 5, -4, 0, 0, 0, 0] }} transition={loop(5, [0.17, 0.21, 0.25, 0.4, 0.68, 0.88, 1])} className="absolute top-1/2 left-1/2 -mt-[82px] -ml-7 grid h-[164px] w-14 place-items-center rounded-2xl border border-current bg-raised"><Lock size={20} /></Loop.span>
  </div>
);

/** Pull the lie, and what stood on it falls one after another. */
export const Falls = () => (
  <div className="relative h-[170px] w-full max-w-[400px]">
    <Wires wires={[16, 50, 84].map((x) => ({ from: [50, 22] as Point, to: [x, 80] as Point, dashed: true, className: "text-risk/60" }))} />
    {[16, 50, 84].map((x, i) => <Pulse key={x} from={[50, 22]} to={[x, 80]} className="bg-risk text-risk" seconds={0.8} delay={0.5 + i * 0.35} every={4.6} />)}
    <Loop.span animate={{ x: [0, -5, 5, 0, 0] }} transition={loop(4.6, [0, 0.04, 0.08, 0.12, 1])} className="absolute inset-x-0 top-1 flex justify-center"><span className={cn(chip, "border-risk/60 bg-risk-soft font-medium text-risk")}><X size={14} />Fake contact</span></Loop.span>
    {["Phone", "Account", "Payment"].map((t, i) => (
      <span key={t} className="absolute bottom-1 w-[96px] -translate-x-1/2" style={{ left: `${[16, 50, 84][i]}%` }}>
        <Loop.span animate={{ rotate: [0, 0, i % 2 ? 8 : -8, i % 2 ? 8 : -8, 0], y: [0, 0, 9, 9, 0], opacity: [1, 1, 0.45, 0.45, 1] }} transition={{ ...loop(4.6, [0, 0.22, 0.32, 0.88, 1]), delay: i * 0.35 }} className={cn(chip, "justify-center text-ink-2")}>{t}</Loop.span>
      </span>))}
  </div>
);

/** Each entry locks in turn. A changed one shows at once. */
export const Chain = () => (
  <div className="flex items-center">
    {[0, 1, 2, 3, 4].map((i) => (
      <span key={i} className="flex items-center">
        {i > 0 && <i className="relative h-0.5 w-5 overflow-hidden bg-ok/25 sm:w-7"><Loop.i animate={{ x: ["-100%", "0%", "0%", "-100%"] }} transition={{ ...loop(5, [0, 0.08, 0.96, 1]), delay: i * 0.32 }} className="absolute inset-0 bg-ok" /></i>}
        <Loop.span animate={{ scale: [0.86, 1.1, 1, 1, 0.86], ...(i === 2 && { color: ["#62d2a2", "#62d2a2", "#62d2a2", "#f78f86", "#62d2a2"], rotate: [0, 0, 0, 9, 0] }) }} transition={{ ...loop(5, [0, 0.06, 0.12, i === 2 ? 0.72 : 0.94, 1]), delay: i * 0.32 }} className="grid size-11 place-items-center rounded-xl border border-current bg-ok-soft text-ok sm:size-14"><Lock size={17} /></Loop.span>
      </span>))}
  </div>
);

/** What happened in Mobile: the check went to the number in the email. */
export const WrongCall = () => {
  const city: Point = [12, 50], bad: Point = [66, 22], good: Point = [66, 78];
  return (
    <div aria-hidden className="dots card relative h-[250px] w-full overflow-hidden rounded-[24px]">
      <Wires wires={[{ from: city, to: bad, className: "text-risk/70" }, { from: city, to: good, dashed: true }]} />
      {[0, 0.9, 1.8].map((d) => <Pulse key={d} from={city} to={bad} className="bg-risk text-risk" seconds={1.2} delay={d} every={2.7} />)}
      <Spot at={city} icon={Building2} label="The city" tone="text-ink" />
      <Spot at={bad} icon={HatGlasses} label="Number in the email" tone="text-risk" ring />
      <Spot at={good} icon={Phone} label="Number on file" tone="text-ink-3" />
    </div>
  );
};
const Spot = ({ at, icon: Icon, label, tone, ring }: { at: Point; icon: LucideIcon; label: string; tone: string; ring?: boolean }) => (
  <span className={cn("absolute flex -translate-y-1/2 items-center gap-3", tone)} style={{ left: `calc(${at[0]}% - 28px)`, top: `${at[1]}%` }}>
    <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl border border-current bg-raised">{ring && <i className="absolute inset-0 animate-ring rounded-2xl border border-current" />}<Icon size={24} /></span>
    <span className={cn("text-[13px] leading-4 font-medium", at[0] < 20 && "absolute top-full left-1/2 mt-2 -translate-x-1/2 whitespace-nowrap")}>{label}</span>
  </span>
);

/** Slides a block in the first time it is seen. */
export function Rise({ children, delay = 0, className, as = "div" }: { children: ReactNode; delay?: number; className?: string; as?: "div" | "li" }) {
  const Tag = as === "li" ? motion.li : motion.div;
  return <MotionConfig reducedMotion="user"><Tag initial={{ y: 26, opacity: 0.001 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ type: "spring", stiffness: 120, damping: 20, delay }} className={className}>{children}</Tag></MotionConfig>;
}

/** Counts up to its number once it is on screen. The page is sent with the final number, so it reads the same without scripts. */
export function CountUp({ to, prefix = "", suffix = "", digits = 0, className }: { to: number; prefix?: string; suffix?: string; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), seen = useInView(ref, { once: true }), still = useReducedMotion();
  const text = (n: number) => `${prefix}${n.toFixed(digits)}${suffix}`;
  useEffect(() => {
    const el = ref.current;
    if (!el || !seen || still) return;
    const run = animate(0, to, { duration: 1.5, ease: "easeOut", onUpdate: (n) => { el.textContent = `${prefix}${n.toFixed(digits)}${suffix}`; } });
    return () => { run.stop(); el.textContent = `${prefix}${to.toFixed(digits)}${suffix}`; };
  }, [seen, still, to, prefix, suffix, digits]);
  return <span ref={ref} className={cn("tabular-nums", className)}>{text(to)}</span>;
}

/** Two bars that grow to their share. */
export const Bars = ({ from, to, className }: { from: number; to: number; className: string }) => (
  <div aria-hidden className="grid gap-2">{[from, to].map((v, i) => <span key={i} className="block h-3 overflow-hidden rounded-full bg-ink/8"><motion.i initial={{ width: 0 }} whileInView={{ width: `${Math.max(1.5, v)}%` }} viewport={{ once: true }} transition={{ duration: 1.2, delay: i * 0.35, ease: "easeOut" }} className={cn("block h-full rounded-full", i ? className : "bg-ink-3")} /></span>)}</div>
);
/** Twelve shields that land one by one. */
export const Shields = () => (
  <div aria-hidden className="flex gap-1.5">{Array.from({ length: 12 }, (_, i) => <motion.i key={i} initial={{ scale: 0, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 420, damping: 18, delay: i * 0.09 }} className="grid aspect-square min-w-0 flex-1 place-items-center rounded-md bg-ok-soft text-ok"><Check size={13} /></motion.i>)}</div>
);
