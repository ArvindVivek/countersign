"use client";
import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, use, useMemo, type ReactNode } from "react";
import { advanceStory, resetDemo } from "@/app/actions";
import type { StoryStep } from "@/server/contracts";
import { Button, buttonClass } from "@/ui/kit/button";
import { Tip } from "@/ui/kit/overlay";
import { toast } from "@/ui/kit/toast";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { useAct } from "@/ui/lib/use-act";
import { useProgress } from "@/ui/lib/use-progress";
import { useShell } from "./context";

interface Story { next: StoryStep | null; advance: () => void; again: () => void; busy: boolean }
const Ctx = createContext<Story | null>(null);

/** One story for the bar and the command menu, so a step started in one shows in the other. */
/** After the rogue agent's three tries there is no request to show, so the story opens the list of what was stopped. */
const ROGUE_DONE = 6;

export function StoryProvider({ children }: { children: ReactNode }) {
  const { story } = useShell();
  const router = useRouter();
  const [act, busy] = useAct();
  const next = story.steps[story.step] ?? null;
  const value = useMemo(() => ({
    next, busy,
    again: () => act(resetDemo, () => router.push("/app")),
    advance: () => act(async () => {
      const r = await advanceStory();
      if (!r) return;
      if ("ok" in r) { if (!r.ok) toast(r.message, "bad"); return; }
      if (r.focusCaseNumber) router.push(`/app/requests/${r.focusCaseNumber}`);
      else if (r.step === ROGUE_DONE) router.push("/app/blocked");
    }),
  }), [next, busy, act, router]);
  return <Ctx value={value}>{children}</Ctx>;
}
export function useStory(): Story {
  const v = use(Ctx);
  if (!v) throw new Error("useStory needs StoryProvider");
  return v;
}

/** A glass card under the page, never on top of it. */
export function StoryDock() {
  const { story } = useShell();
  const { next, advance, again, busy } = useStory();
  const [shown, show] = usePref<"yes" | "no">("story", "yes");
  const progress = useProgress(busy ? "story" : null);
  if (shown === "no")
    return <button onClick={() => show("yes")} className="mx-auto rounded-full glass px-3 py-1 text-xs text-ink-2 hover:text-ink max-md:my-1.5 max-md:min-h-10">Show the guided story</button>;
  const at = Math.min(story.step + 1, story.steps.length);
  return (
    <aside aria-label="Guided story" className="relative mx-auto w-full max-w-[880px] overflow-hidden glass px-4 pt-3.5 pb-3 max-md:rounded-t-xl max-md:border-x-0 max-md:border-b-0 md:rounded-xl md:pr-3 md:pl-5">
      <div role="img" aria-label={`Step ${at} of ${story.steps.length}`} className="absolute inset-x-4 top-0 flex gap-1 md:inset-x-5">
        {story.steps.map((s, i) => <i key={s.index} className={cn("h-[3px] flex-1 rounded-b-full transition-colors duration-500", i < story.step ? "bg-ink-2" : i === story.step ? cn("bg-accent-ink", busy && "animate-pulse") : "bg-ink/10")} />)}
      </div>
      <div className="flex items-center gap-x-3 md:gap-x-5">
        {next ? (
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-baseline gap-2 text-base font-medium"><span className="truncate">{next.title}</span><span className="shrink-0 text-xs font-normal text-ink-3 max-sm:hidden">{next.date}</span></p>
            {/* Both lines share one cell, so the card keeps its height when a step starts. */}
            <div className="grid text-ink-2 max-md:text-xs">
              <p className={cn("col-start-1 row-start-1", busy && "invisible")}>{next.body}</p>
              <p role="status" className="col-start-1 row-start-1 line-clamp-2 text-ink">{busy && (progress ? progress.text : "Started. Each finished step shows here.")}</p>
            </div>
          </div>
        ) : <p className="min-w-0 flex-1 text-ink-2">That is the whole story.</p>}
        {!next && <><Button look="quiet" busy={busy} onClick={again}>Play again</Button><Link href="/app/lab" className={buttonClass("primary")}>Try an attack</Link></>}
        {next && <Button look="primary" busy={busy} onClick={advance}>{next.cta}{!busy && <ArrowRight size={14} />}</Button>}
        <Tip text="Hide the guided story" side="top"><button onClick={() => show("no")} aria-label="Hide the guided story" className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-ink/8 hover:text-ink max-md:-mr-2 max-md:size-10"><X size={14} /></button></Tip>
      </div>
    </aside>
  );
}
