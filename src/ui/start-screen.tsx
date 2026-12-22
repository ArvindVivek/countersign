"use client";
import { ArrowRight, CircleAlert, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startDemo } from "@/app/actions";
import { Wordmark } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";

export function StartScreen() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = () => start(async () => {
    setError(null);
    try {
      const r = await startDemo();
      if (r.ok) router.push("/app"); else setError(r.message);
    } catch (e) { console.error(e); setError("The demo could not start. Try again in a moment."); }
  });
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-6 py-10">
      <div className="w-full max-w-[460px]">
        <div className="flex items-center gap-2"><Wordmark /><span className="text-base font-semibold">Countersign</span></div>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Before money moves, ask who could have faked the proof.</h1>
        <p className="mt-3 text-base text-ink-2">You will run payments for Ridgeline Builders, a construction company we made up. It comes with ten vendors, sixteen weeks of bills, and one thief who has been patient since May.</p>
        <div className="mt-6 h-10" aria-live="polite">
          {pending ? <p className="flex h-10 items-center gap-2 text-ink-2"><LoaderCircle size={16} className="animate-spin" />Setting up the company, its vendors and its history</p>
            : <Button look="primary" onClick={go} className="h-10 px-4 text-base">Open the practice company<ArrowRight size={16} /></Button>}
        </div>
        {error && <p className="mt-3 flex items-start gap-1.5 text-bad"><CircleAlert size={14} className="mt-[3px]" />{error}</p>}
        <p className="mt-6 text-ink-3">No sign-up. No real money, people or bank accounts.</p>
      </div>
    </main>
  );
}
