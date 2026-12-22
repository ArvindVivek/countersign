"use client";
import { Check, PhoneOff, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { LiveCall } from "@/server/contracts";
import { cn, initials, phone } from "@/ui/lib/format";
import { PER_LINE, RING, transcript } from "./script";

const spring = { type: "spring", stiffness: 420, damping: 32 } as const;

/** Bars that move while someone is speaking. */
const Voice = ({ on }: { on: boolean }) => (
  <span aria-hidden className="flex h-5 items-center gap-[3px]">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={cn("w-[3px] rounded-full bg-current transition-all", on ? "h-full animate-wave" : "h-1")} style={{ animationDelay: `${i * -170}ms` }} />)}</span>
);

const Face = ({ name, talking, ringing, className }: { name: string; talking: boolean; ringing?: boolean; className: string }) => (
  <span className={cn("relative grid size-14 shrink-0 place-items-center rounded-full border-2 border-current text-lg font-semibold sm:size-16", className)}>
    {(talking || ringing) && <i aria-hidden className="absolute inset-0 animate-ring rounded-full border-2 border-current" />}
    <span className="text-ink">{initials(name)}</span>
  </span>
);

/** A phone call with its words. Live, it rings and speaks line by line. Later, it is a transcript to read. */
export function CallCard({ call, live = false, speed = 1 }: { call: LiveCall; live?: boolean; speed?: number }) {
  const lines = transcript(call);
  const [spoken, setShown] = useState(live ? 0 : lines.length + 1);
  // A call that stops being the live one shows its whole transcript at once.
  const shown = live ? spoken : lines.length + 1;
  useEffect(() => {
    if (shown > lines.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), (shown === 0 ? RING : PER_LINE) / speed);
    return () => clearTimeout(t);
  }, [shown, lines.length, speed]);
  const ringing = shown === 0, over = shown > lines.length, now = over || ringing ? null : lines[shown - 1];
  const End = { confirmed: Check, denied: X, no_answer: PhoneOff }[call.outcome];
  return (
    <section aria-label={`Simulated call with ${call.calleeName}`} className="w-full max-w-[560px]">
      <header className="flex items-center gap-3 sm:gap-4">
        <Face name={call.callerName} talking={!!now?.us} className="border-current bg-employee-soft text-employee" />
        <span className={cn("flex min-w-0 flex-1 flex-col items-center text-center", now?.us ? "text-employee" : "text-phone")}>
          <Voice on={!!now} />
          <span className="mt-1 text-xs text-ink-2">{ringing ? "Ringing" : over ? "Call ended" : "On the phone"}<span className="block text-ink-3">Simulated</span></span>
        </span>
        <Face name={call.calleeName} talking={!!now && !now.us} ringing={ringing} className="bg-phone-soft text-phone" />
      </header>
      <div className="mt-2 flex justify-between gap-4 text-xs"><span className="text-ink-2">{call.callerName}</span><span className="text-right"><span className="block text-ink-2">{call.calleeName}</span><span className="num text-ink-3">{phone(call.number)}</span></span></div>
      <p className={cn("mx-auto mt-1 flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium", call.trusted ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>{call.trusted ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}{call.trusted ? "A number we already trusted" : "The number the sender gave us"}</p>
      <ol aria-live={live ? "polite" : undefined} className="mt-4 grid gap-2">
        {lines.slice(0, shown).map((l, i) => (
          <motion.li key={i} initial={live ? { opacity: 0, y: 10, scale: 0.96 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring}
            className={cn("w-fit max-w-[82%] rounded-2xl px-3.5 py-2 text-base", l.us ? "rounded-bl-md bg-raised" : "justify-self-end rounded-br-md bg-phone-soft")}><span className="sr-only">{l.us ? call.callerName : call.calleeName}: </span>{l.text}</motion.li>
        ))}
        {over && (
          <motion.li initial={live ? { opacity: 0, scale: 0.7 } : false} animate={{ opacity: 1, scale: 1 }} transition={spring} className={cn("mx-auto mt-1 flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium", call.outcome === "denied" ? "border-bad/50 text-bad" : call.outcome === "confirmed" && call.trusted ? "border-ok/50 text-ok" : "border-warn/50 text-warn")}>
            <End size={14} />{call.outcome === "no_answer" ? "Nobody answered" : call.outcome === "denied" ? "They said no" : call.trusted ? "They said yes" : "They said yes, but it doesn’t count"}
          </motion.li>
        )}
      </ol>
    </section>
  );
}
