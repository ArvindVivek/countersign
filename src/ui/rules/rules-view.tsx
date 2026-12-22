"use client";
import { Check, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import { Switch } from "radix-ui";
import { useState } from "react";
import { setEvidenceRule, unfreeze } from "@/app/actions";
import type { PolicyView } from "@/server/contracts";
import { Pill, Tile } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { Dialog } from "@/ui/kit/overlay";
import { Wrap } from "@/ui/kit/page";
import { Seal } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "@/ui/shell/context";

const WHERE = {
  verifier: { title: "Our own code", note: "The last check before a payment. The agent can’t reach it.", icon: Lock },
  swytchcode: { title: "Swytchcode", note: "Outside our code, so it holds even if our agent breaks.", icon: ShieldCheck },
};

export function RulesView({ policies }: { policies: PolicyView[] }) {
  const { shell } = useShell();
  const [asking, setAsking] = useState(false);
  const [act, busy] = useAct();
  const on = shell.workspace.evidenceRule;
  const flip = (v: boolean) => (v ? act(() => setEvidenceRule(true)) : setAsking(true));
  return (
    <Wrap className="gap-6">
      <section className={cn("card relative flex items-center gap-6 overflow-hidden p-5 max-sm:items-start md:px-6", !on && "border-risk")}>
        <i aria-hidden className={cn("pointer-events-none absolute -top-24 -left-20 size-72 rounded-full opacity-[0.16] blur-3xl", on ? "bg-ok" : "bg-risk")} />
        <Seal size={92} tone={on ? "ok" : "risk"} halves={on ? ["text-mailbox", "text-phone"] : ["text-risk", null]} className="max-sm:hidden">{on ? <Check size={22} /> : <TriangleAlert size={20} />}</Seal>
        <div className="relative min-w-0 flex-1">
          <h2 className="text-xl font-semibold tracking-tight">The evidence rule</h2>
          <p className="mt-0.5 max-w-[58ch] text-base text-ink-2">Money goes somewhere new only when two separate parties back it, and one is a call to a number we already trusted.</p>
          {!on && <p className="mt-1.5 flex items-center gap-1.5 text-risk"><TriangleAlert size={14} />Off. One good fake email can move money right now.</p>}
        </div>
        <label className="relative flex shrink-0 items-center gap-2.5 max-md:min-h-10"><span className="font-medium">{on ? "On" : "Off"}</span>
          <Switch.Root checked={on} disabled={busy} onCheckedChange={flip} aria-label="The evidence rule" className="relative h-7 w-12 rounded-full bg-risk transition-colors disabled:opacity-60 data-[state=checked]:bg-ok"><Switch.Thumb className="absolute top-1 left-1 size-5 rounded-full bg-surface transition-transform data-[state=checked]:translate-x-5" /></Switch.Root>
        </label>
      </section>
      {shell.workspace.frozen && (
        <section className="card flex flex-wrap items-center gap-3 border-risk px-5 py-4"><p className="min-w-0 flex-1 basis-60"><span className="font-semibold">All payments are frozen.</span> <span className="text-ink-2">Too many calls were refused, or money went missing.</span></p><Button busy={busy} onClick={() => act(unfreeze)}>Let payments run again</Button></section>
      )}
      {(["verifier", "swytchcode"] as const).map((layer) => { const mine = policies.filter((p) => p.layer === layer), W = WHERE[layer]; return mine.length > 0 && (
        <section key={layer}>
          <div className="mb-3 flex items-center gap-3 px-1"><Tile icon={W.icon} /><div><h2 className="text-base font-semibold">{W.title}</h2><p className="text-ink-3">{W.note}</p></div></div>
          <ul className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {mine.map((p) => (
              <li key={p.id} id={p.id} className="card flex min-w-0 scroll-mt-20 flex-col p-4 target:border-accent-ink">
                <div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{p.title}</h3>{p.blockedCount > 0 && <Pill tone="bad">Stopped {p.blockedCount}</Pill>}</div>
                <p className="mt-1 text-ink-2">{p.plain}</p>
                <details className="mt-2"><summary className="w-fit text-xs text-ink-3 hover:text-ink max-md:flex max-md:min-h-10 max-md:items-center">Exact rule</summary><pre className="num mt-1.5 max-h-64 overflow-auto rounded-md border border-line bg-raised p-3 text-xs">{p.rule}</pre></details>
              </li>
            ))}
          </ul>
        </section>); })}
      <Dialog open={asking} onOpenChange={setAsking} title="Turn off the evidence rule?" className="max-w-md"
        description="Requests will pass on one party’s word. In this practice company, the next fake bank change will go through.">
        <div className="flex justify-end gap-2"><Button onClick={() => setAsking(false)}>Keep it on</Button><Button look="danger" busy={busy} onClick={() => act(() => setEvidenceRule(false), () => setAsking(false))}>Turn it off</Button></div>
      </Dialog>
    </Wrap>
  );
}
