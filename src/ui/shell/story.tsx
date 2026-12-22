"use client";
import { ArrowRight, Bot, Check, FileText, Flag, Mail, Pause, PhoneCall, Play, RotateCcw, ShieldOff, Siren, UserPlus, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { advanceStory } from "@/app/actions";
import type { StoryStep } from "@/server/contracts";
import { Button, buttonClass } from "@/ui/kit/button";
import { Tip } from "@/ui/kit/overlay";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { useLive } from "@/ui/live/stage";
import { useShell } from "./context";

/** One story for the bar, the stage and the command menu, so a step started in one shows in the others. */
interface Story { next: StoryStep | null; advance: () => void; busy: boolean; auto: boolean; setAuto: (on: boolean) => void }
const Ctx = createContext<Story | null>(null);

/** After the rogue agent's three tries there is no request to show, so the story opens the list of what was stopped. */
const ROGUE_DONE = 6;
/** Hands-free, the end of each step stays up this long. */
const BREATH = 2400;

export function StoryProvider({ children }: { children: ReactNode }) {
  const { story } = useShell();
  const router = useRouter();
  const { run, show, over, setEnd, close } = useLive();
  const [auto, setAuto] = useState(false);
  const next = story.steps[story.step] ?? null, busy = !!show;
  const advance = useCallback(() => {
    if (!next) return;
    let href: string | null = null;
    run(next.title, async () => {
      const r = await advanceStory();
      if (r && "ok" in r) { setAuto(false); return { ok: false, message: r.message }; }
      if (r?.focusCaseNumber) href = `/app/requests/${r.focusCaseNumber}`;
      else if (r?.step === ROGUE_DONE) href = "/app/blocked";
    }, () => { if (href) router.push(href); });
  }, [next, run, router]);
  useEffect(() => { setEnd(next ? { text: `Next: ${next.title}`, cta: next.cta, go: advance } : null); }, [next, advance, setEnd]);
  useEffect(() => {
    if (!auto || (show && !over)) return;
    const t = setTimeout(() => { if (next) advance(); else { setAuto(false); close(); } }, show ? BREATH : 0);
    return () => clearTimeout(t);
  }, [auto, show, over, next, advance, close]);
  const value = useMemo(() => ({ next, busy, advance, auto, setAuto }), [next, busy, advance, auto]);
  return <Ctx value={value}>{children}</Ctx>;
}
export function useStory(): Story {
  const v = use(Ctx);
  if (!v) throw new Error("useStory needs StoryProvider");
  return v;
}

const ICONS: LucideIcon[] = [Mail, UserPlus, FileText, PhoneCall, PhoneCall, Bot, ShieldOff, Siren];

/** The demo's own controls, always at the top: where you are, the next step, play it all, and start over. */
export function StoryBar() {
  const { story, setPanel } = useShell();
  const { next, advance, busy, auto, setAuto } = useStory();
  const [shown, show] = usePref<"yes" | "no">("story", "yes");
  if (shown === "no")
    return <button onClick={() => show("yes")} className="mx-auto flex items-center gap-1.5 rounded-full glass px-3 py-1 text-xs text-ink-2 hover:text-ink max-md:my-1.5 max-md:min-h-10"><Flag size={12} />Show the guided story</button>;
  const at = Math.min(story.step + 1, story.steps.length);
  return (
    <aside aria-label="Guided story" className="card relative shrink-0 overflow-hidden rounded-xl px-3 py-2.5 max-md:rounded-none max-md:border-x-0 md:px-4">
      <div aria-hidden className="absolute inset-x-0 top-0 flex gap-0.5 sm:hidden">{story.steps.map((s, i) => <i key={s.index} className={cn("h-[3px] flex-1", i < story.step ? "bg-ok" : i === story.step ? "bg-accent-ink" : "bg-ink/10")} />)}</div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <ol role="img" aria-label={`Step ${at} of ${story.steps.length}`} className="flex items-center max-lg:order-last max-lg:w-full max-sm:hidden">
          {story.steps.map((s, i) => { const Icon = ICONS[i] ?? Flag, done = i < story.step, now = i === story.step; return (
            <li key={s.index} title={s.title} className="flex items-center max-lg:flex-1 last:max-lg:flex-none">
              <span className={cn("relative grid size-7 place-items-center rounded-full border transition-colors duration-500", done ? "border-ok/50 bg-ok-soft text-ok" : now ? "border-accent-ink bg-accent-soft text-accent-ink" : "border-line-strong text-ink-3")}>{now && <i className="absolute inset-0 animate-ring rounded-full border border-accent-ink" />}{done ? <Check size={14} /> : <Icon size={14} />}</span>
              {i < story.steps.length - 1 && <i className={cn("h-px w-3 max-lg:w-auto max-lg:flex-1", done ? "bg-ok/60" : "bg-line-strong")} />}
            </li>); })}
        </ol>
        <div className="min-w-0 flex-1 basis-52">
          <p className="truncate text-base font-semibold">{next ? next.title : "That is the whole story."}</p>
          <p className="truncate text-ink-2">{next ? next.body : "Now try to rob it yourself."}</p>
        </div>
        <div className="flex items-center gap-1.5 max-sm:w-full">
          <Tip text="Put the company back to Monday morning"><Button look="quiet" disabled={busy} onClick={() => setPanel("restart")}><RotateCcw size={14} />Restart</Button></Tip>
          {next && <Button onClick={() => setAuto(!auto)} aria-pressed={auto}>{auto ? <Pause size={14} /> : <Play size={14} />}{auto ? "Pause" : "Play it all"}</Button>}
          {next ? <Button look="primary" busy={busy} onClick={advance} className="max-sm:flex-1">{next.cta}{!busy && <ArrowRight size={14} />}</Button> : <Link href="/app/lab" className={buttonClass("primary")}>Try an attack</Link>}
          <Tip text="Hide the guided story"><button onClick={() => show("no")} aria-label="Hide the guided story" className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-ink/8 hover:text-ink max-md:size-10 max-sm:hidden"><X size={14} /></button></Tip>
        </div>
      </div>
    </aside>
  );
}
