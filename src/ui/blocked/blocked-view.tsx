"use client";
import { ChevronRight, CircleAlert, CircleCheck, Mail, OctagonMinus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { GateEventView, GateLayer } from "@/server/contracts";
import { Empty, Segmented, Tile } from "@/ui/kit/bits";
import { buttonClass } from "@/ui/kit/button";
import { PageHead, Wrap } from "@/ui/kit/page";
import { cn, money, time } from "@/ui/lib/format";
import { noTicketId, TONE_SOFT, TONE_TEXT, toolName } from "@/ui/lib/meta";

export const LAYER: Record<GateLayer, string> = { swytchcode: "Swytchcode", verifier: "Our verifier", local_policy: "Practice gateway" };
const DECISION = { allowed: { label: "Allowed", tone: "ok", icon: CircleCheck }, blocked: { label: "Blocked", tone: "bad", icon: OctagonMinus }, error: { label: "Failed safely", tone: "warn", icon: CircleAlert } } as const;
const ALERT = { sent: "Alert sent", outbox: "Alert written, not mailed in practice mode", failed: "Alert could not be sent" };

const amountIn = (a: Record<string, unknown>) => { const v = a.amountCents ?? a.amount_cents ?? a.amount; return typeof v === "number" && v > 0 ? money(v) : null; };

export function BlockedView({ events }: { events: GateEventView[] }) {
  const [all, setAll] = useState(false);
  const blocked = events.filter((e) => e.decision !== "allowed");
  const shown = all ? events : blocked;
  return (
    <>
      <PageHead title="Safety">
        <Segmented label="Show" value={all ? "all" : "blocked"} onChange={(v) => setAll(v === "all")} options={[{ id: "blocked", label: `Blocked ${blocked.length}` }, { id: "all", label: `All ${events.length}` }]} />
      </PageHead>
      {!shown.length ? <Empty icon={ShieldCheck} title="Nothing has been blocked yet" action={<Link href="/app/lab" className={buttonClass("primary")}>Open the attack lab</Link>}>Run an attack and every refused call lands here.</Empty> : (
        <Wrap><div data-tour="blocked">
        <ul className="grid grid-cols-1 gap-2.5">
          {shown.map((e) => { const d = DECISION[e.decision]; const amount = amountIn(e.args); return (
            <li key={e.id}>
              <details className="card group overflow-hidden">
                <summary data-row="" className="flex items-center gap-4 p-4 outline-offset-[-2px] hover:bg-hover">
                  <Tile icon={d.icon} size={36} className={cn(TONE_SOFT[d.tone], TONE_TEXT[d.tone])} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{toolName(e.tool)}{amount && <span className="font-medium text-ink-2 tabular-nums"> {amount}</span>}</span><span className="block break-words text-ink-2">{noTicketId(e.message)}</span></span>
                  <span className="shrink-0 text-right text-xs text-ink-3 max-sm:hidden"><span className="block">{e.decision === "allowed" ? "Allowed" : `${LAYER[e.layer]} said no`}</span><time>{time(e.at)}</time></span>
                  <ChevronRight size={16} className="text-ink-3 transition-transform group-open:rotate-90" />
                </summary>
                <div className="grid grid-cols-1 gap-5 border-t border-line bg-raised p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <div className="min-w-0">
                    <dl className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1">
                      <dt className="text-ink-2">Stopped by</dt><dd>{e.decision === "allowed" ? "Nothing, it was allowed" : LAYER[e.layer]}</dd>
                      {e.ruleId && <><dt className="text-ink-2">Rule</dt><dd><Link href={`/app/rules#${e.ruleId}`} className="num break-all text-accent-ink hover:underline">{e.ruleId}</Link></dd></>}
                      {e.caseNumber && <><dt className="text-ink-2">Request</dt><dd><Link href={`/app/requests/${e.caseNumber}`} className="num text-accent-ink hover:underline">{e.caseNumber}</Link></dd></>}
                      {e.attack && <><dt className="text-ink-2">Part of</dt><dd>An attack you ran in the lab</dd></>}
                      <dt className="text-ink-2">Tool</dt><dd className="num break-all">{e.tool}</dd>
                    </dl>
                    <details className="mt-3"><summary className="text-ink-2 hover:text-ink max-md:min-h-10">Exact call</summary><pre className="num mt-1 max-h-56 overflow-auto rounded-md border border-line bg-surface p-2 whitespace-pre-wrap">{JSON.stringify(e.args, null, 2)}</pre></details>
                  </div>
                  {e.alert ? (
                    <div className="min-w-0 rounded-lg border border-line-strong bg-surface">
                      <p className="flex items-center gap-1.5 border-b border-line px-3 py-2 text-ink-2"><Mail size={14} />{ALERT[e.alert.state]}, to {e.alert.toAddr}</p>
                      <div className="px-3 py-2.5"><p className="font-medium">{e.alert.subject}</p><p className="mt-1 max-h-72 overflow-y-auto break-words whitespace-pre-wrap text-ink-2">{e.alert.body}</p></div>
                    </div>
                  ) : <p className="text-ink-2">{e.decision === "allowed" ? "No alert was needed." : "This one did not send a separate alert."}</p>}
                </div>
              </details>
            </li>); })}
        </ul>
        </div></Wrap>
      )}
    </>
  );
}
