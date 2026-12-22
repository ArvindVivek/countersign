"use client";
import { TriangleAlert } from "lucide-react";
import { Switch } from "radix-ui";
import { useState } from "react";
import { setEvidenceRule, unfreeze } from "@/app/actions";
import type { PolicyView } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { Dialog } from "@/ui/kit/overlay";
import { Wrap } from "@/ui/kit/page";
import { cn, plural } from "@/ui/lib/format";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "@/ui/shell/context";

const WHERE = {
  verifier: { title: "Checked by our verifier", note: "Runs in our own code, right before a payment. The agent can’t reach it." },
  swytchcode: { title: "Checked by Swytchcode", note: "Runs outside our code. Even if our agent breaks, these still hold." },
};

export function RulesView({ policies }: { policies: PolicyView[] }) {
  const { shell } = useShell();
  const [asking, setAsking] = useState(false);
  const [act, busy] = useAct();
  const on = shell.workspace.evidenceRule;
  const flip = (v: boolean) => (v ? act(() => setEvidenceRule(true)) : setAsking(true));
  return (
    <Wrap className="max-w-[1080px]">
      <section className={cn("flex items-start gap-4 rounded-lg border px-4 py-3.5", on ? "border-line-strong" : "border-risk bg-risk-soft")}>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">The evidence rule</h2>
          <p className="text-ink-2">Money goes to a new place only when two separate parties back it, and one of them is a recorded call to a number we already trusted.</p>
          {!on && <p className="mt-1 flex items-center gap-1.5 text-risk"><TriangleAlert size={14} />Off. One convincing email is enough to move money right now.</p>}
        </div>
        <label className="flex shrink-0 items-center gap-2 max-md:min-h-10"><span className="font-medium">{on ? "On" : "Off"}</span>
          <Switch.Root checked={on} disabled={busy} onCheckedChange={flip} aria-label="The evidence rule" className="relative h-5 w-9 rounded-full border border-risk bg-risk disabled:opacity-60 data-[state=checked]:border-ok data-[state=checked]:bg-ok"><Switch.Thumb className="absolute top-[2px] left-[2px] size-3.5 rounded-full bg-surface transition-transform data-[state=checked]:translate-x-4" /></Switch.Root>
        </label>
      </section>
      {shell.workspace.frozen && (
        <section className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-risk px-4 py-3"><p className="min-w-0 flex-1 basis-60"><span className="font-semibold">All payments are frozen.</span> <span className="text-ink-2">Too many calls were refused, or money went missing.</span></p><Button busy={busy} onClick={() => act(unfreeze)}>Let payments run again</Button></section>
      )}
      {(["verifier", "swytchcode"] as const).map((layer) => { const mine = policies.filter((p) => p.layer === layer); return mine.length > 0 && (
        <section key={layer} className="@container mt-7">
          <h2 className="text-base font-semibold">{WHERE[layer].title}</h2><p className="text-ink-2">{WHERE[layer].note}</p>
          <ul className="mt-2 border-t border-line">
            {mine.map((p) => (
              <li key={p.id} id={p.id} className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)_auto] gap-x-6 border-b border-line py-2.5 target:bg-accent-soft @min-[760px]:grid-cols-[230px_minmax(0,1fr)_112px]">
                <h3 className="font-medium">{p.title}</h3>
                <p className={cn("text-right @min-[760px]:order-3", p.blockedCount ? "text-ink" : "text-ink-3")}>{p.blockedCount ? `Stopped ${plural(p.blockedCount, "call")}` : "Not needed yet"}</p>
                <div className="min-w-0 max-w-[72ch] @max-[759px]:col-span-2"><p className="text-ink-2">{p.plain}</p>
                <details className="mt-0.5"><summary className="w-fit text-xs text-ink-3 hover:text-ink max-md:flex max-md:min-h-10 max-md:items-center">Show the exact rule</summary><pre className="num mt-1 overflow-x-auto rounded-md bg-raised p-3">{p.rule}</pre></details></div>
              </li>
            ))}
          </ul>
        </section>); })}
      <Dialog open={asking} onOpenChange={setAsking} title="Turn off the evidence rule?" className="max-w-md"
        description="Requests will pass on one party’s word, the way most companies work today. In this practice company, the next fake bank change will go through and money will leave.">
        <div className="flex justify-end gap-2"><Button onClick={() => setAsking(false)}>Keep it on</Button><Button look="danger" busy={busy} onClick={() => act(() => setEvidenceRule(false), () => setAsking(false))}>Turn it off</Button></div>
      </Dialog>
    </Wrap>
  );
}
