"use client";
import { ChevronRight, CircleAlert, CircleCheck, Mail, OctagonMinus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { GateEventView, GateLayer } from "@/server/contracts";
import { Empty, Mark } from "@/ui/kit/bits";
import { PageHead } from "@/ui/kit/page";
import { cn, money, plural, time } from "@/ui/lib/format";

export const LAYER: Record<GateLayer, string> = { swytchcode: "Swytchcode", verifier: "Our verifier", local_policy: "Practice gateway" };
const DECISION = { allowed: { label: "Allowed", tone: "ok", icon: CircleCheck }, blocked: { label: "Blocked", tone: "bad", icon: OctagonMinus }, error: { label: "Failed safely", tone: "warn", icon: CircleAlert } } as const;
const ALERT = { sent: "Alert sent", outbox: "Alert written, not mailed in practice mode", failed: "Alert could not be sent" };

export function toolName(tool: string): string {
  const t = tool.toLowerCase();
  if (t.includes("ticket")) return "Ask for a payment ticket";
  if (t.includes("mail") || t.includes("message")) return "Send an email";
  if (t.includes("transfer") || t.includes("payout") || t.includes("execute") || t.includes("pay")) return "Send money";
  if (t.includes("approv")) return "Approve a payment";
  const w = tool.replace(/[._-]+/g, " ").trim();
  return w[0].toUpperCase() + w.slice(1);
}
const amountIn = (a: Record<string, unknown>) => { const v = a.amountCents ?? a.amount_cents ?? a.amount; return typeof v === "number" && v > 0 ? money(v) : null; };

export function BlockedView({ events }: { events: GateEventView[] }) {
  const [all, setAll] = useState(false);
  const blocked = events.filter((e) => e.decision !== "allowed");
  const shown = all ? events : blocked;
  return (
    <>
      <PageHead title="Blocked calls" note="Everything the agent tried to do with money or mail, and what stopped it.">
        <div role="group" aria-label="Show" className="flex rounded-md border border-line-strong p-px">
          {[[false, `Blocked ${blocked.length}`], [true, `All ${events.length}`]].map(([v, l]) => <button key={String(v)} aria-pressed={all === v} onClick={() => setAll(v as boolean)} className={cn("h-6 rounded-sm px-2.5 text-xs text-ink-2 max-md:h-10", all === v && "bg-selected text-ink")}>{l}</button>)}
        </div>
      </PageHead>
      {!shown.length ? <Empty icon={ShieldCheck} title="Nothing has been blocked yet" action={<Link href="/app/lab" className="text-accent-ink hover:underline">Open the attack lab</Link>}>Run an attack and every refused call lands here, with the rule that stopped it.</Empty> : (
        <ul>
          {shown.map((e) => { const d = DECISION[e.decision]; const amount = amountIn(e.args); return (
            <li key={e.id}>
              <details className="group border-b border-line">
                <summary data-row="" className="grid grid-cols-[14px_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2 outline-offset-[-2px] hover:bg-hover md:px-6 lg:grid-cols-[14px_110px_200px_minmax(0,1fr)_130px_110px]">
                  <ChevronRight size={14} className="mt-[3px] text-ink-3 transition-transform group-open:rotate-90" />
                  <Mark icon={d.icon} tone={d.tone} className="max-lg:order-2 max-lg:justify-self-end">{d.label}</Mark>
                  <span className="min-w-0 truncate font-medium max-lg:order-1">{toolName(e.tool)}{amount && <span className="num font-normal"> {amount}</span>}</span>
                  <span className="min-w-0 break-words text-ink-2 max-lg:order-3 max-lg:col-span-2 max-lg:col-start-2">{e.message}</span>
                  <span className="text-ink-2 max-lg:order-4 max-lg:col-start-2">{LAYER[e.layer]}</span>
                  <time className="text-right text-xs leading-5 text-ink-3 max-lg:order-5">{time(e.at)}</time>
                </summary>
                <div className="grid grid-cols-1 gap-5 bg-raised px-4 py-4 md:pr-6 md:pl-13 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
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
      )}
      {shown.length > 0 && <p className="px-4 py-3 text-ink-3 md:px-6">{plural(shown.length, "call")}, newest first.</p>}
    </>
  );
}
