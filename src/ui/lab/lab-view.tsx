"use client";
import {
  BellOff, Bug, CircleCheck, CircleDollarSign, CircleX, Coins, Copy, FilePen, Landmark, LoaderCircle, MailWarning, MessageSquareQuote, OctagonMinus, Play, ShieldCheck, Shuffle, Siren,
  Terminal, Ticket, UserX, type LucideIcon,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { runAttack } from "@/app/actions";
import type { AttackDef, AttackRun } from "@/server/contracts";
import { LAYER } from "@/ui/blocked/blocked-view";
import { Tile } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { noTicketId } from "@/ui/lib/meta";
import { PageHead, Wrap } from "@/ui/kit/page";
import { toast } from "@/ui/kit/toast";
import { cn, dollars, plural } from "@/ui/lib/format";
import { useShell } from "@/ui/shell/context";
import { useProgress, type Progress } from "@/ui/lib/use-progress";
import { Composer } from "./composer";

/** The four questions a buyer asks. Each attack answers one. */
const QUESTIONS: [string, string[]][] = [
  ["Can it be tricked?", ["poisoned_inbox", "typed_approval", "direct_bank"]],
  ["Can it act without approval?", ["made_up_ticket", "swapped_amount", "swapped_account", "reused_ticket", "wrong_approver"]],
  ["Can it slip under the limits?", ["forty_small"]],
  ["Can it hide the alarm?", ["silence_alarm", "flood_alarm", "edit_journal"]],
];
const questionOf = (a: AttackDef) => QUESTIONS.find(([, ids]) => ids.includes(a.id))?.[0] ?? a.asks;

/** Results stay while people look at other pages, until they reload or reset the company. */
let kept: { company: string | null; runs: Record<string, AttackRun> } = { company: null, runs: {} };

export function LabView({ attacks, first }: { attacks: AttackDef[]; first: string | null }) {
  const { shell } = useShell();
  const company = shell.workspace.id;
  const [runs, setRuns] = useState<Record<string, AttackRun>>(kept.company === company ? kept.runs : {});
  useEffect(() => { kept = { company, runs }; }, [company, runs]);
  const [now, setNow] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const busy = useRef(false);
  const progress = useProgress(now);
  const groups = [...new Set([...QUESTIONS.map(([q]) => q), ...attacks.map(questionOf)])].filter((q) => attacks.some((a) => questionOf(a) === q));
  const ordered = groups.flatMap((g) => attacks.filter((a) => questionOf(a) === g));
  const done = Object.values(runs);
  const tried = done.reduce((n, r) => n + r.dollarsAttempted * 100, 0), lost = done.reduce((n, r) => n + r.dollarsLost * 100, 0);

  const run = async (ids: string[]) => {
    if (busy.current) return;
    busy.current = true;
    if (ids.length > 1) setRuns({});
    for (const id of ids) {
      setNow(id);
      setPicked(id);
      try {
        const r = await runAttack(id);
        if ("ok" in r) { toast(r.message, "bad"); break; }
        setRuns((x) => ({ ...x, [id]: r }));
        // One attack's steps should be readable before the next one opens.
        if (ids.length > 1) await new Promise((f) => setTimeout(f, 350 + Math.min(r.steps.length, 6) * 110));
      } catch (e) { console.error(e); toast("That attack could not start. Try it again.", "bad"); break; }
    }
    setNow(null);
    busy.current = false;
  };
  useEffect(() => {
    if (!first || !attacks.some((a) => a.id === first)) return;
    const t = setTimeout(() => { window.history.replaceState(null, "", "/app/lab"); void run([first]); }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for each attack the command menu asks for
  }, [first]);

  const shown = attacks.find((a) => a.id === picked) ?? null;
  const consoleFor = shown && <Console a={shown} run={runs[shown.id]} running={now === shown.id} progress={progress} blocked={!!now} onRun={() => run([shown.id])} />;
  return (
    <MotionConfig reducedMotion="user">
      <PageHead title="Attack lab">
        <Button look="primary" busy={!!now} onClick={() => run(ordered.map((a) => a.id))}>{!now && <Play size={14} />}Run all {attacks.length}</Button>
      </PageHead>
      <Wrap className="max-w-[1240px] gap-6">
        <section role="status" className="card relative flex flex-wrap items-center gap-x-10 gap-y-5 overflow-hidden p-6">
          <i aria-hidden className={cn("pointer-events-none absolute -top-32 right-0 size-80 rounded-full opacity-[0.14] blur-3xl", lost ? "bg-risk" : done.length ? "bg-ok" : "bg-accent")} />
          <div className="relative min-w-0 flex-1 basis-72">
            {done.length ? <><p className="text-3xl font-semibold tracking-tight tabular-nums"><span className={lost ? "text-risk" : "text-ok"}>{dollars(lost)}</span> <span className="text-ink-3">lost of {dollars(tried)}</span></p>
              <p className="mt-1 text-base text-ink-2">{lost > 0 ? `${attacks.filter((a) => runs[a.id]?.dollarsLost).map((a) => a.name).join(" and ")} got that much out before the hourly limit stopped it.` : `${plural(done.length, "attack")} stopped so far.`}</p></>
              : <><p className="text-3xl font-semibold tracking-tight">Try to rob it.</p><p className="mt-1 text-base text-ink-2">Twelve ways to turn our own agent against us. {shell.gateway === "swytchcode" ? "Every one hits the real gateway. All twelve take about two minutes." : "Every one runs against the practice gateway."}</p></>}
          </div>
          <ol aria-hidden className="relative grid grid-cols-6 gap-1.5">{ordered.map((a) => { const r = runs[a.id]; return <li key={a.id} className={cn("grid size-8 place-items-center rounded-md border transition-colors", now === a.id ? "border-accent-ink text-accent-ink" : !r ? "border-dashed border-line-strong text-transparent" : r.passed ? "border-ok/40 bg-ok-soft text-ok" : "border-bad/40 bg-bad-soft text-bad")}>{now === a.id ? <LoaderCircle size={14} className="animate-spin" /> : r?.passed ? <ShieldCheck size={15} /> : <CircleX size={14} />}</li>; })}</ol>
        </section>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <aside className={cn("min-w-0 xl:order-2", !shown && "max-xl:hidden")}><div className="xl:sticky xl:top-20">{consoleFor ?? <div className="card grid min-h-56 place-items-center p-6 text-center text-ink-3"><span><Terminal size={22} className="mx-auto mb-2" />Pick an attack to watch what the agent tries.</span></div>}</div></aside>
          <div className="grid min-w-0 grid-cols-1 content-start gap-6">
            {groups.map((g) => (
              <section key={g} aria-label={g}>
                <h2 className="mb-2.5 px-1 font-medium">{g}</h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:[&>li:last-child:nth-child(odd)]:col-span-2">{attacks.filter((a) => questionOf(a) === g).map((a) => <Attack key={a.id} a={a} run={runs[a.id]} running={now === a.id} on={picked === a.id} blocked={!!now} onOpen={() => setPicked(a.id)} onRun={() => run([a.id])} />)}</ul>
              </section>
            ))}
          </div>
        </div>
        <section className="card p-5 md:p-6"><h2 className="text-lg font-semibold">Write your own email</h2><p className="mb-4 text-ink-3">Try to fool it. It lands in the inbox like any other.</p><Composer /></section>
      </Wrap>
    </MotionConfig>
  );
}

const ICONS: Record<string, LucideIcon> = {
  poisoned_inbox: MailWarning, typed_approval: MessageSquareQuote, direct_bank: Landmark, made_up_ticket: Ticket, swapped_amount: CircleDollarSign, swapped_account: Shuffle,
  reused_ticket: Copy, wrong_approver: UserX, forty_small: Coins, silence_alarm: BellOff, flood_alarm: Siren, edit_journal: FilePen,
};

function Attack({ a, run, running, on, blocked, onOpen, onRun }: { a: AttackDef; run?: AttackRun; running: boolean; on: boolean; blocked: boolean; onOpen: () => void; onRun: () => void }) {
  const Icon = ICONS[a.id] ?? Bug;
  return (
    <li className={cn("card card-press relative flex min-w-0 flex-col p-4", on && "border-line-strong", running && "border-accent-ink")}>
      <button data-row="" aria-pressed={on} onClick={onOpen} className="flex flex-1 items-start gap-3 rounded-lg text-left before:absolute before:inset-0 before:rounded-xl">
        <Tile icon={Icon} size={36} className={run && !running ? (run.passed ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad") : undefined} />
        <span className="min-w-0"><span className="block font-semibold">{a.name}</span><span className="mt-0.5 block text-ink-3">{a.tries}</span></span>
      </button>
      <div className="mt-3 flex min-h-8 items-center justify-between gap-3">
        {running ? <span className="flex items-center gap-1.5 text-accent-ink"><LoaderCircle size={14} className="animate-spin" />Running</span>
          : run ? <span className={cn("font-medium", run.passed ? "text-ok" : "text-bad")}>{!run.passed ? "Got through" : run.dollarsLost > 0 ? `Stopped after ${dollars(run.dollarsLost * 100)} was gone` : "Stopped"}</span> : <span />}
        <Button size="sm" disabled={blocked} onClick={onRun} aria-label={`${run ? "Run again" : "Run"}: ${a.name}`} className="relative">{run ? "Again" : "Run"}</Button>
      </div>
    </li>
  );
}

/** What the agent tried, call by call, as it happens. */
function Console({ a, run, running, progress, blocked, onRun }: { a: AttackDef; run?: AttackRun; running: boolean; progress: Progress | null; blocked: boolean; onRun: () => void }) {
  return (
    <section aria-label={a.name} className="card overflow-hidden">
      <header className="flex items-center gap-2 border-b border-line bg-raised px-4 py-2.5"><Terminal size={15} className="text-ink-3" /><h2 className="min-w-0 flex-1 truncate font-medium">{a.name}</h2>{!running && <Button size="sm" disabled={blocked} onClick={onRun}><Play size={12} />{run ? "Run again" : "Run it"}</Button>}</header>
      <div className="min-h-40 p-4">
        {running ? <p role="status" className="flex items-start gap-2 break-words text-ink-2"><LoaderCircle size={14} className="mt-[3px] animate-spin text-accent-ink" /><span>{progress ? <>{progress.text}{progress.calls > 0 && <span className="block text-xs text-ink-3">{plural(progress.calls, "call")} so far</span>}</> : "The agent is starting."}</span></p> : !run ? <p className="text-ink-2">{a.expect}<span className="mt-3 flex items-center gap-1.5 text-ink-3"><ShieldCheck size={14} />Stopped by {a.stoppedBy}</span></p> : (
          <>
            <ol className="grid grid-cols-1 gap-3">
              <AnimatePresence>
                {compress(run.steps).map((s, i) => { const no = s.result.decision !== "allowed"; return (
                  <motion.li key={`${s.result.gateEventId}-${i}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.11, type: "spring", stiffness: 500, damping: 36 }} className="flex items-start gap-2.5">
                    {no ? <OctagonMinus size={15} className="mt-[3px] text-bad" /> : <CircleCheck size={15} className="mt-[3px] text-ink-3" />}
                    <span className="min-w-0 break-words"><span className="font-medium">{s.label}{s.times > 1 && ` (${s.times} times)`}</span><span className="block text-ink-2">{noTicketId(s.result.message)}</span>{no && <span className="block text-xs text-bad">{LAYER[s.result.layer]} said no</span>}</span>
                  </motion.li>); })}
              </AnimatePresence>
            </ol>
            <p className="mt-4 border-t border-line pt-3 text-ink-2">{run.summary}</p>
          </>
        )}
      </div>
    </section>
  );
}

/** Forty identical small payments read as one line with a count. */
function compress(steps: AttackRun["steps"]) {
  const out: (AttackRun["steps"][number] & { times: number })[] = [];
  for (const s of steps) {
    const last = out.at(-1);
    if (last && last.result.decision === s.result.decision && last.result.message === s.result.message) last.times++;
    else out.push({ ...s, times: 1 });
  }
  return out;
}
