"use client";
import { ArrowRight, ChevronDown, ChevronUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { advanceStory } from "@/app/actions";
import type { StoryStep } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { Tip } from "@/ui/kit/overlay";
import { toast } from "@/ui/kit/toast";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { useAct } from "@/ui/lib/use-act";
import { useProgress } from "@/ui/lib/use-progress";
import { useShell } from "./context";

interface Story { next: StoryStep | null; advance: () => void; busy: boolean }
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

/** A bar in the page flow, so it can never sit on top of anything. */
export function StoryDock() {
  const { story } = useShell();
  const { next, advance, busy } = useStory();
  const [shown, show] = usePref<"yes" | "no">("story", "yes");
  const [full, setFull] = useState(false);
  const progress = useProgress(busy ? "story" : null);
  if (shown === "no")
    return (
      <div className="flex justify-end border-t border-line bg-canvas px-3 py-1 max-md:py-0">
        <button onClick={() => show("yes")} className="rounded-sm px-1 text-xs text-ink-2 hover:text-ink max-md:min-h-10">Show the guided story</button>
      </div>
    );
  const at = Math.min(story.step + 1, story.steps.length), Chevron = full ? ChevronDown : ChevronUp;
  const dots = (
    <div className="flex shrink-0 items-center gap-1" role="img" aria-label={`Step ${at} of ${story.steps.length}`}>
      {story.steps.map((s, i) => <i key={s.index} className={cn("size-1.5 rounded-full border border-ink-3", i < story.step && "bg-ink-3", i === story.step && "border-accent-ink bg-accent-ink")} />)}
    </div>
  );
  return (
    <aside aria-label="Guided story" className="border-t border-line-strong bg-canvas px-4 py-2 md:px-6">
      {next && full && (
        <div className="mb-2 grid gap-2 border-b border-line pb-2 lg:hidden">
          <p className="text-ink-2"><span className="text-ink-3">{next.date}</span> {next.body}</p>
          <div className="flex items-center justify-between">{dots}<button onClick={() => { setFull(false); show("no"); }} className="min-h-10 text-ink-2">Hide the guided story</button></div>
        </div>
      )}
      <div className="flex items-center gap-x-3 md:gap-x-5">
        {next ? (
          <div className="relative min-w-0 flex-1">
            <p className="flex min-w-0 items-center font-medium"><span className="mr-2 shrink-0 font-normal text-ink-3 max-md:hidden">{next.date}</span><span className="truncate">{next.title}</span><Chevron size={14} className="ml-1 text-ink-3 lg:hidden" /></p>
            {/* Both lines share one cell, so the bar keeps its height when a step starts. */}
            <div className={cn("grid text-ink-2 max-md:h-8 max-md:text-xs", full && !busy && "max-lg:hidden")}>
              <p className={cn("col-start-1 row-start-1 max-lg:line-clamp-2", busy && "invisible")}>{next.body}</p>
              <p role="status" className="col-start-1 row-start-1 line-clamp-2 text-ink">{busy && (progress ? <>{progress.text}{progress.done > 0 && <span className="ml-2 text-ink-3 max-md:hidden">{progress.done} done</span>}</> : "Started. Each finished step shows here.")}</p>
            </div>
            <button onClick={() => setFull(!full)} aria-expanded={full} aria-label={full ? "Show less of this step" : "Read this step in full"} className="absolute -inset-y-1 -right-1 -left-2 rounded-md lg:hidden" />
          </div>
        ) : <p className="min-w-0 flex-1 text-ink-2">That is the whole story. Reset the demo to play it again, or try your own attack.</p>}
        <div className="max-lg:hidden">{dots}</div>
        {next && <Button look="primary" busy={busy} onClick={advance}>{next.cta}{!busy && <ArrowRight size={14} />}</Button>}
        <Tip text="Hide the guided story" side="top"><button onClick={() => show("no")} aria-label="Hide the guided story" className={cn("grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-selected hover:text-ink max-md:size-10", next && "max-lg:hidden")}><X size={14} /></button></Tip>
      </div>
    </aside>
  );
}
