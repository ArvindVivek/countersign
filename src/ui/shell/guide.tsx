"use client";
import { ArrowLeft, ArrowRight, Check, ListOrdered, Lock, RotateCcw, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useSyncExternalStore } from "react";
import { advanceStory } from "@/app/actions";
import type { StoryView } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuLine, MenuTrigger } from "@/ui/kit/overlay";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { useWork } from "@/ui/live/work";
import { useShell } from "./context";
import { STOPS, stopAt } from "./stops";

/** Where the guide is and whether it is open. Kept in the browser, so it survives a reload. */
export function useGuide() {
  const { story } = useShell();
  const router = useRouter();
  const [saved, save] = usePref<string>("guide", "0");
  const [shown, show] = usePref<"yes" | "no">("guide-open", "yes");
  const at = stopAt(Number(saved), story.step);
  const go = (i: number, marks: StoryView["marks"] = story.marks) => { save(String(i)); router.push(STOPS[i].href(marks)); };
  return { at, go, open: shown === "yes", close: () => show("no"), start: () => { show("yes"); go(at); } };
}
const useReady = () => useSyncExternalStore(() => () => {}, () => true, () => false);

/** Puts a frame around the part a stop talks about, once that part is on the page. */
function useFrame(name: string, active: boolean, fresh: unknown, tab: string | null) {
  const seen = useRef("");
  useEffect(() => {
    if (!active) { seen.current = ""; return; }
    let el: HTMLElement | null = null, tries = 0;
    const find = () => {
      el = [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((e) => e.offsetParent !== null) ?? null;
      if (!el) { if (++tries > 40) clearInterval(timer); return; }
      clearInterval(timer);
      el.dataset.tourOn = "";
      if (seen.current === name) return;
      seen.current = name;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.55 ? "start" : "center", behavior: still ? "auto" : "smooth" });
    };
    const timer = setInterval(find, 100);
    return () => { clearInterval(timer); if (el) delete el.dataset.tourOn; };
  }, [name, active, fresh, tab]);
}

/** The way through the product, one feature at a time, on the real pages. It never moves by itself and can be closed at any point. */
export function Guide() {
  const { open } = useGuide(), ready = useReady();
  if (ready && !open) return null;
  return (
    <aside aria-label="Guide" className="shrink-0 border-t border-line-strong bg-raised md:rounded-xl md:border">
      <div className={cn(!ready && "invisible")}><Steps /></div>
    </aside>
  );
}

function Steps() {
  const { story, setPanel } = useShell();
  const { at, go, close, open } = useGuide();
  const { run, busy } = useWork();
  const path = usePathname(), query = useSearchParams();
  const stop = STOPS[at], next = STOPS[at + 1], href = stop.href(story.marks), here = path === href.split("?")[0];
  const pending = stop.act !== undefined && story.step === stop.act;
  useFrame(stop.target, open && here && !busy, story, query.get("tab"));

  const forward = () => {
    if (!next) { close(); return; }
    if (!pending) { go(at + 1); return; }
    let marks = story.marks;
    run(story.steps[stop.act!].title, async () => {
      const r = await advanceStory();
      if (r && "ok" in r) return { ok: false, message: r.message };
      if (r) marks = r.marks;
    }, () => go(at + 1, marks));
  };
  return (
    <>
      <div role="progressbar" aria-label="Progress through the guide" aria-valuemin={1} aria-valuemax={STOPS.length} aria-valuenow={at + 1} className="mx-px h-0.5 overflow-hidden bg-line md:rounded-t-xl"><i className="block h-full bg-accent-ink transition-[width] duration-300" style={{ width: `${((at + 1) / STOPS.length) * 100}%` }} /></div>
      <div className="relative flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 md:px-5">
        <div className="min-w-0 flex-1 basis-80 max-sm:basis-full" aria-live="polite">
          <p className="text-xs text-ink-3 max-sm:pr-10"><span className="tabular-nums">Step {at + 1} of {STOPS.length}</span> · {stop.chapter}</p>
          <h2 className="mt-0.5 text-base font-semibold">{stop.title}</h2>
          <p className="max-w-[92ch] text-ink-2">{stop.body}</p>
        </div>
        <div className="flex items-center gap-1.5 max-sm:w-full">
          <Menu>
            <MenuTrigger aria-label="All steps" title="All steps" className="grid size-9 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-ink/8 hover:text-ink max-md:size-10"><ListOrdered size={16} /></MenuTrigger>
            <MenuContent align="end" side="top" className="quiet-scroll max-h-[70dvh] w-80 overflow-y-auto">
              {STOPS.map((s, i) => { const locked = s.need > story.step; return (
                <Fragment key={s.id}>
                  {s.chapter !== STOPS[i - 1]?.chapter && <MenuLabel>{s.chapter}</MenuLabel>}
                  <MenuItem disabled={locked || busy} onSelect={() => go(i)} className={cn(locked && "opacity-45")}><span className="w-4 text-right text-ink-3 tabular-nums">{i + 1}</span><span className="min-w-0 flex-1 truncate">{s.title}</span>{i === at ? <Check size={14} /> : locked && <Lock size={12} className="text-ink-3" />}</MenuItem>
                </Fragment>); })}
              <MenuLine />
              <MenuItem onSelect={() => setPanel("restart")}><RotateCcw size={14} />Restart the demo</MenuItem>
            </MenuContent>
          </Menu>
          <Button look="quiet" disabled={at === 0 || busy} onClick={() => go(at - 1)}><ArrowLeft size={14} />Back</Button>
          {here || busy
            ? <Button look="primary" busy={busy} onClick={forward} className="min-w-0 max-sm:flex-1">{!next ? "Finish" : pending ? story.steps[stop.act!].cta : "Next"}{!busy && next && <ArrowRight size={14} />}</Button>
            : <Button look="primary" onClick={() => go(at)} className="max-sm:flex-1">Show me</Button>}
          <button onClick={close} aria-label="Close the guide" title="Close the guide" className="max-sm:absolute max-sm:top-1 max-sm:right-2 grid size-9 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-ink/8 hover:text-ink max-md:size-10"><X size={16} /></button>
        </div>
      </div>
    </>
  );
}
