"use client";
import { Check, Inbox, OctagonX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CaseRow } from "@/server/contracts";
import { Seal, SealMark } from "@/ui/kit/seal";
import { cn, dollars } from "@/ui/lib/format";
import { groupOf } from "@/ui/lib/meta";
import { Pulse, Wires, type Point } from "@/ui/live/wire";
import { useShell } from "@/ui/shell/context";

const IN: Point = [14, 50], RULE: Point = [40, 50], OUT: Point[] = [[66, 17], [66, 50], [66, 83]];

/** The whole company in one picture: what came in, the rule, and where it ended up. Every number is counted from the requests. */
export function MoneyFlow({ rows }: { rows: CaseRow[] }) {
  const { shell } = useShell();
  const sum = (list: CaseRow[]) => list.reduce((n, r) => n + r.amountCents, 0);
  // Only money we are really keeping back: not what is proven and waits for a person, and not what already left.
  const waiting = rows.filter((r) => groupOf(r) !== "done" && r.ruling !== "proven" && r.status !== "recovering");
  const cleared = rows.filter((r) => r.status === "done" && r.ruling === "proven" && r.amountCents > 0);
  return (
    <section aria-label="Where the money stands" className="card relative overflow-hidden rounded-2xl">
      <i aria-hidden className="absolute -top-24 left-[22%] size-80 rounded-full bg-mailbox opacity-[0.13] blur-3xl" /><i aria-hidden className="absolute -bottom-28 left-[34%] size-80 rounded-full bg-phone opacity-[0.12] blur-3xl" />
      <div className="relative m-4 h-[232px] sm:mx-7">
        <Wires wires={[{ from: IN, to: RULE }, { from: RULE, to: OUT[0], className: "text-ok/50" }, { from: RULE, to: OUT[1], className: "text-warn/50" }, { from: RULE, to: OUT[2], className: "text-bad/50" }]} />
        {[0, 1.1, 2.2].map((d) => <Pulse key={d} from={IN} to={RULE} className="bg-accent-ink text-accent-ink" seconds={1} delay={d} every={3.3} />)}
        <Pulse from={RULE} to={OUT[0]} className="bg-ok text-ok" seconds={1.1} delay={1} every={3.3} />
        {waiting.length > 0 && <Pulse from={RULE} to={OUT[1]} className="bg-warn text-warn" seconds={1.1} delay={2.1} every={3.3} />}
        {shell.counts.blocked > 0 && <Pulse from={RULE} to={OUT[2]} className="bg-bad text-bad" seconds={1.1} delay={3.2} every={3.3} />}
        <div className="absolute top-1/2 left-0 grid w-[14%] min-w-15 -translate-y-1/2 place-items-center"><span className="grid size-13 place-items-center rounded-2xl border border-line-strong bg-raised sm:size-16"><Inbox size={26} className="text-accent-ink" /></span><b className="mt-2 text-xl leading-6 font-semibold tabular-nums">{rows.length}</b><span className="text-xs text-ink-3">requests</span></div>
        <span className="absolute top-1/2 left-[40%] -translate-1/2 animate-drift"><Seal halves={["text-mailbox", "text-phone"]} tone="ok" size={118} className="max-sm:hidden"><Check size={26} className="text-ink" /></Seal><Seal halves={["text-mailbox", "text-phone"]} tone="ok" size={66} className="sm:hidden"><Check size={16} className="text-ink" /></Seal></span>
        <Out at={0} label="Proven and paid" value={dollars(sum(cleared))} tone="text-ok" icon={<SealMark ruling="proven" size={20} />} href="/app/payments" />
        <Out at={1} label="Waiting for proof" value={dollars(sum(waiting))} tone="text-warn" icon={<SealMark ruling="not_proven" size={20} />} href="/app?show=needs" />
        <Out at={2} label="Calls blocked" value={String(shell.counts.blocked)} tone="text-bad" icon={<OctagonX size={19} />} href="/app/blocked" />
      </div>
    </section>
  );
}
const Out = ({ at, label, value, tone, icon, href }: { at: number; label: string; value: string; tone: string; icon: ReactNode; href: string }) => (
  <Link href={href} className="absolute right-0 left-[66%] flex h-[62px] -translate-y-1/2 items-center gap-3 rounded-xl border border-line-strong bg-raised px-3 transition-colors hover:border-current sm:px-4" style={{ top: `${OUT[at][1]}%` }}>
    <span className={cn("max-sm:hidden", tone)}>{icon}</span><span className="min-w-0"><span className="block text-xs leading-4 text-ink-3">{label}</span><span className={cn("block text-lg leading-5 font-semibold tracking-tight tabular-nums sm:text-xl sm:leading-6", tone)}>{value}</span></span>
  </Link>
);
