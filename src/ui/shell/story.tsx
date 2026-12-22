"use client";
import { ArrowRight, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { advanceStory } from "@/app/actions";
import { Button } from "@/ui/kit/button";
import { Tip } from "@/ui/kit/overlay";
import { toast } from "@/ui/kit/toast";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "./context";

export function useStory() {
  const { story, cases } = useShell();
  const router = useRouter();
  const [act, busy] = useAct();
  const next = story.steps[story.step] ?? null;
  const advance = () => act(async () => {
    const r = await advanceStory();
    if (!r) return;
    if ("ok" in r) { if (!r.ok) toast(r.message, "bad"); return; }
    if (r.focusCaseId) router.push(`/app/requests/${cases.find((c) => c.id === r.focusCaseId)?.number ?? r.focusCaseId}`);
  });
  return { next, advance, busy, story };
}

/** A bar in the page flow, so it can never sit on top of anything. */
export function StoryDock() {
  const { next, advance, busy, story } = useStory();
  const [shown, show] = usePref<"yes" | "no">("story", "yes");
  if (shown === "no")
    return (
      <div className="flex justify-end border-t border-line bg-canvas px-3 py-1 max-md:hidden">
        <button onClick={() => show("yes")} className="rounded-sm px-1 text-xs text-ink-2 hover:text-ink">Show the guided story</button>
      </div>
    );
  return (
    <aside aria-label="Guided story" className="flex items-center gap-x-5 gap-y-2 border-t border-line-strong bg-canvas px-4 py-2 max-md:flex-wrap md:justify-end">
      <div className="min-w-0 md:max-w-[760px] md:text-right max-md:basis-full">
        {next ? (
          <>
            <p className="font-medium"><span className="mr-2 font-normal text-ink-3">{next.date}</span>{next.title}</p>
            <p className="text-ink-2">{next.body}</p>
          </>
        ) : <p className="text-ink-2">That is the whole story. Reset the demo to play it again, or try your own attack.</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1" role="img" aria-label={`Step ${Math.min(story.step + 1, story.steps.length)} of ${story.steps.length}`}>
        {story.steps.map((s, i) => <i key={s.index} className={cn("size-1.5 rounded-full border border-ink-3", i < story.step && "bg-ink-3", i === story.step && "border-accent-ink bg-accent-ink")} />)}
      </div>
      {next && <Button look="primary" busy={busy} onClick={advance} className="max-md:ml-auto">{next.cta}<ArrowRight size={14} /></Button>}
      <Tip text="Hide the guided story" side="top"><button onClick={() => show("no")} aria-label="Hide the guided story" className={cn("grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-selected hover:text-ink max-md:size-10", !next && "max-md:ml-auto")}><X size={14} /></button></Tip>
    </aside>
  );
}
