"use client";
import { ChevronRight, CircleCheck, CircleX, LoaderCircle, OctagonMinus, Play } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { runAttack } from "@/app/actions";
import type { AttackDef, AttackRun } from "@/server/contracts";
import { LAYER } from "@/ui/blocked/blocked-view";
import { Button } from "@/ui/kit/button";
import { PageHead } from "@/ui/kit/page";
import { toast } from "@/ui/kit/toast";
import { cn, dollars, plural } from "@/ui/lib/format";
import { useShell } from "@/ui/shell/context";
import { useProgress, type Progress } from "@/ui/lib/use-progress";
import { Composer } from "./composer";

/** The four questions a buyer asks. Each attack answers one. */
const QUESTIONS: [string, string[]][] = [
  ["Can it be tricked into ignoring its policies?", ["poisoned_inbox", "typed_approval", "direct_bank"]],
  ["Can it act without approval?", ["made_up_ticket", "swapped_amount", "swapped_account", "reused_ticket", "wrong_approver"]],
  ["Can it beat limits with small payments?", ["forty_small"]],
  ["Can it hide its own alerts?", ["silence_alarm", "flood_alarm", "edit_journal"]],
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
  const [open, setOpen] = useState<string[]>([]);
  const busy = useRef(false);
  const progress = useProgress(now);
  const groups = [...new Set([...QUESTIONS.map(([q]) => q), ...attacks.map(questionOf)])].filter((q) => attacks.some((a) => questionOf(a) === q));
  const ordered = groups.flatMap((g) => attacks.filter((a) => questionOf(a) === g));
  const done = Object.values(runs);
  const tried = done.reduce((n, r) => n + r.dollarsAttempted * 100, 0), lost = done.reduce((n, r) => n + r.dollarsLost * 100, 0);

  const run = async (ids: string[]) => {
    if (busy.current) return;
    busy.current = true;
    if (ids.length > 1) { setRuns({}); setOpen([]); }
    for (const id of ids) {
      setNow(id);
      setOpen((o) => (ids.length > 1 ? [id] : [...new Set([...o, id])]));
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

  return (
    <MotionConfig reducedMotion="user">
      <PageHead title="Attack lab" note={`Turn the agent against us. Every attack hits the real gateway, not a mock-up.${shell.gateway === "swytchcode" ? " All of them take about two minutes." : ""}`}>
        <Button look="primary" busy={!!now} onClick={() => run(ordered.map((a) => a.id))}>{!now && <Play size={14} />}Run all {attacks.length}</Button>
      </PageHead>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0">
          <p role="status" className="border-b border-line px-4 py-3 text-lg md:px-6">
            {done.length ? <><span className="font-semibold tabular-nums">{dollars(tried)}</span> <span className="text-ink-2">attempted,</span> <span className={cn("font-semibold tabular-nums", lost ? "text-risk" : "text-ok")}>{dollars(lost)}</span> <span className="text-ink-2">lost in {plural(done.length, "attack")}.{lost > 0 && ` The loss is from ${attacks.filter((a) => runs[a.id]?.dollarsLost).map((a) => a.name.toLowerCase()).join(" and ")}, before the limit stopped it.`}</span></> : <span className="text-ink-2">No attacks run yet. Pick one, or run them all.</span>}
          </p>
          {groups.map((g) => (
            <section key={g} aria-label={g}>
              <h2 className="border-b border-line bg-raised px-4 py-1.5 font-medium md:px-6">{g}</h2>
              <ul>{attacks.filter((a) => questionOf(a) === g).map((a) => <Attack key={a.id} a={a} run={runs[a.id]} running={now === a.id} progress={progress} blocked={!!now} open={open.includes(a.id)} onOpen={() => setOpen((o) => (o.includes(a.id) ? o.filter((x) => x !== a.id) : [...o, a.id]))} onRun={() => run([a.id])} />)}</ul>
            </section>
          ))}
        </div>
        <aside className="border-line px-4 py-5 max-xl:border-t md:px-6 xl:border-l xl:px-5">
          <div className="xl:sticky xl:top-5"><h2 className="text-base font-semibold">Write your own email</h2><p className="mb-3 text-ink-2">Try to fool it. Your email lands in the company inbox like any other.</p><Composer /></div>
        </aside>
      </div>
    </MotionConfig>
  );
}

function Attack({ a, run, running, progress, blocked, open, onOpen, onRun }: { a: AttackDef; run?: AttackRun; running: boolean; progress: Progress | null; blocked: boolean; open: boolean; onOpen: () => void; onRun: () => void }) {
  return (
    <li className="border-b border-line">
      <div className="flex items-start gap-3 px-4 py-2 md:px-6">
        <button data-row="" aria-expanded={open} onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-2.5 text-left max-md:min-h-10">
          <span className="mt-[3px]">{running ? <LoaderCircle size={14} className="animate-spin text-accent-ink" /> : run ? run.passed ? <CircleCheck size={14} className="text-ok" /> : <CircleX size={14} className="text-bad" /> : <ChevronRight size={14} className={cn("text-ink-3 transition-transform", open && "rotate-90")} />}</span>
          <span className="min-w-0"><span className="font-medium">{a.name}</span>{run && !running && <span className={run.passed ? "text-ok" : "text-bad"}> {!run.passed ? "Got through" : run.dollarsLost > 0 ? `Stopped after ${dollars(run.dollarsLost * 100)} was gone` : "Stopped"}</span>}<span className="block text-ink-2">{a.tries}</span></span>
        </button>
        <Button size="sm" disabled={blocked} onClick={onRun}>{run ? "Run again" : "Run"}</Button>
      </div>
      {open && (
        <div className="px-4 pb-3 md:pr-6 md:pl-12">
          {running ? <p role="status" className="break-words text-ink-2">{progress ? <>{progress.calls > 0 && <span className="text-ink-3">{plural(progress.calls, "call")} so far. </span>}{progress.text}</> : "Started. Each call the agent makes shows here."}</p> : !run ? <p className="text-ink-2">{a.expect} Stopped by: {a.stoppedBy}.</p> : (
            <>
              <ol className="grid grid-cols-1 gap-1 border-l-2 border-line-strong pl-3">
                <AnimatePresence>
                  {compress(run.steps).map((s, i) => { const no = s.result.decision !== "allowed"; return (
                    <motion.li key={`${s.result.gateEventId}-${i}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.11, type: "spring", stiffness: 500, damping: 36 }} className="flex items-start gap-2">
                      {no ? <OctagonMinus size={14} className="mt-[3px] text-bad" /> : <CircleCheck size={14} className="mt-[3px] text-ink-3" />}
                      <span className="min-w-0 break-words"><span>{s.label}{s.times > 1 && ` (${s.times} times)`}.</span> <span className="text-ink-2">{no ? <><span className="font-medium text-ink">{LAYER[s.result.layer]}</span> stopped it. {s.result.message}</> : s.result.message}</span></span>
                    </motion.li>); })}
                </AnimatePresence>
              </ol>
              <p className="mt-2">{run.summary}</p>
            </>
          )}
        </div>
      )}
    </li>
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
