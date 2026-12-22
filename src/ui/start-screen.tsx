"use client";
import { ArrowRight, Check, CircleAlert, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { startDemo } from "@/app/actions";
import { Button } from "@/ui/kit/button";
import { Seal } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";

export function StartScreen({ resume }: { resume?: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [, save] = usePref<string>("guide", "0"), [, show] = usePref<"yes" | "no">("guide-open", "yes");
  const [error, setError] = useState<string | null>(null);
  const go = () => start(async () => {
    setError(null);
    try {
      const r = await startDemo();
      if (r.ok) { save("0"); show("yes"); router.push("/app"); } else setError(r.message);
    } catch (e) { console.error(e); setError("The demo could not start. Try again in a moment."); }
  });
  return (
    <main data-theme="dark" className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-5 py-10 text-ink">
      <i aria-hidden className="absolute -top-40 left-[10%] size-[560px] rounded-full bg-mailbox opacity-[0.16] blur-[130px]" />
      <i aria-hidden className="absolute right-[8%] -bottom-48 size-[560px] rounded-full bg-phone opacity-[0.12] blur-[130px]" />
      <div className="glass relative w-full max-w-[460px] rounded-[28px] border border-line-strong p-7 text-center md:p-10">
        <Seal halves={["text-mailbox", pending ? null : "text-phone"]} tone="ok" size={128} className={cn("mx-auto", pending && "animate-pulse")}><Check size={28} className="text-ink" /></Seal>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">You run the money at Ridgeline Builders.</h1>
        <p className="mt-3 text-base text-ink-2">It is a construction company we made up, with one thief who has been patient since May.</p>
        <div className="mt-7 flex h-11 justify-center" aria-live="polite">
          {pending ? <p className="flex h-11 items-center gap-2 text-ink-2"><LoaderCircle size={16} className="animate-spin" />Setting up the company</p>
            : <Button look="primary" onClick={go} className="h-11 rounded-full px-6 text-base">Open the practice company<ArrowRight size={16} /></Button>}
        </div>
        {error && <p className="mt-3 flex items-start justify-center gap-1.5 text-bad"><CircleAlert size={14} className="mt-[3px]" />{error}</p>}
        <div className={cn("mt-2 h-10", pending && "invisible")}>{resume}</div>
        <p className="mt-2 text-ink-3">No sign-up. No real money, people or bank accounts.</p>
      </div>
    </main>
  );
}
