"use client";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import type { CaseRow, LiveEvent, PaymentRow } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { cn, dollars, time } from "@/ui/lib/format";
import { groupOf } from "@/ui/lib/meta";
import { NODES } from "@/ui/live/map";
import { nodeOf, sayOf } from "@/ui/live/script";
import { useWork } from "@/ui/live/work";
import { useNow, useShell } from "@/ui/shell/context";

/** Four totals. Every number is counted from the requests on this page, and opens the list behind it. */
export function Totals({ rows }: { rows: CaseRow[] }) {
  const { shell } = useShell();
  const sum = (list: CaseRow[]) => list.reduce((n, r) => n + r.amountCents, 0);
  // Only money we are really keeping back: not what is proven and waits for a person, and not what already left.
  const waiting = rows.filter((r) => groupOf(r) !== "done" && r.ruling !== "proven" && r.status !== "recovering");
  const cleared = rows.filter((r) => r.status === "done" && r.ruling === "proven" && r.amountCents > 0);
  const missing = rows.filter((r) => r.status === "recovering");
  const needs = rows.filter((r) => groupOf(r) === "needs").length;
  return (
    <section aria-label="Totals" className="card grid grid-cols-2 overflow-hidden lg:grid-cols-4 [&>a]:border-line [&>a:nth-child(even)]:border-l lg:[&>a:not(:first-child)]:border-l max-lg:[&>a:nth-child(n+3)]:border-t">
      <Total label="Needs you" value={String(needs)} note={needs === 1 ? "request" : "requests"} href="/app?show=needs" />
      <Total label="Waiting for proof" value={dollars(sum(waiting))} note={`${waiting.length} held back`} href="/app?status=held" />
      {missing.length
        ? <Total label="Missing" value={dollars(sum(missing))} note="Recovery is open" href="/app/payments" tone="text-bad" />
        : <Total label="Proven and paid" value={dollars(sum(cleared))} note={`${cleared.length} bills`} href="/app/payments" />}
      <Total label="Blocked calls" value={String(shell.counts.blocked)} note="stopped before the bank" href="/app/blocked" />
    </section>
  );
}
const Total = ({ label, value, note, href, tone }: { label: string; value: string; note: string; href: string; tone?: string }) => (
  <Link href={href} className="min-w-0 px-5 py-4 outline-offset-[-3px] transition-colors hover:bg-hover">
    <span className="block text-ink-2">{label}</span>
    <span className={cn("mt-1 block text-2xl font-semibold tracking-tight tabular-nums", tone)}>{value}</span>
    <span className="block text-xs text-ink-3">{note}</span>
  </Link>
);

const WEEK = 7 * 86_400_000, WEEKS = 8;
/** Money sent in each of the last eight weeks, counted back from the company's own clock. */
export function weekly(payments: Pick<PaymentRow, "sentAt" | "amountCents">[], now: string): { from: string; cents: number }[] {
  const end = Date.parse(now);
  return Array.from({ length: WEEKS }, (_, i) => {
    const to = end - (WEEKS - 1 - i) * WEEK, from = to - WEEK;
    return { from: new Date(from).toISOString(), cents: payments.reduce((n, p) => { const t = p.sentAt ? Date.parse(p.sentAt) : NaN; return t > from && t <= to ? n + p.amountCents : n; }, 0) };
  });
}
const short = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
const thousands = (cents: number) => `$${Math.round(cents / 100_000)}K`;

export function PaidByWeek({ payments }: { payments: PaymentRow[] }) {
  const weeks = weekly(payments, useNow()), top = Math.max(1, ...weeks.map((w) => w.cents));
  return (
    <section aria-label="Paid by week" className="card p-5">
      <h2 className="font-medium">Paid by week</h2>
      <ol className="mt-4 flex h-28 items-end gap-2">
        {weeks.map((w, i) => { const last = i === weeks.length - 1; return (
          <li key={i} title={`Week from ${short(w.from)}: ${dollars(w.cents)}`} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <span className="sr-only">Week from {short(w.from)}: {dollars(w.cents)}</span>
            {(last || w.cents === top) && w.cents > 0 && <span aria-hidden className="mb-1 self-center text-xs whitespace-nowrap text-ink-2 tabular-nums">{thousands(w.cents)}</span>}
            <i aria-hidden className={cn("block min-h-0.5 rounded-t-[4px]", last ? "bg-accent-ink" : "bg-ink-3/45")} style={{ height: `${(w.cents / top) * 78}%` }} />
          </li>); })}
      </ol>
      <p aria-hidden className="mt-2 flex justify-between border-t border-line pt-2 text-xs text-ink-3"><span>{short(weeks[0].from)}</span><span>Last 7 days</span></p>
    </section>
  );
}

const SHOWN = 9;
/** The newest entries of the journal. While something runs, its entries land here as the server writes them. */
export function Activity({ recent }: { recent: LiveEvent[] }) {
  const { job, busy } = useWork();
  const known = new Set(recent.map((e) => e.id));
  const list = [...(job?.events ?? []).filter((e) => !known.has(e.id) && !e.gate).reverse(), ...recent].slice(0, SHOWN);
  return (
    <section aria-label="Activity" className="card p-5">
      <h2 className="flex items-center justify-between font-medium">Activity<span className="flex items-center gap-1.5 text-xs font-normal text-ink-3"><i aria-hidden className={cn("size-1.5 rounded-full", busy ? "bg-accent-ink" : "bg-ok")} />{busy ? "Working" : "Up to date"}</span></h2>
      <ol className="mt-3 grid gap-3">
        {list.map((e) => { const n = NODES[nodeOf(e)]; const body = <><span className="font-medium">{e.person?.name ?? n.label}</span> <span className="text-ink-2">{sayOf(e)}</span></>; return (
          <li key={e.id} className="flex animate-fade items-start gap-2.5">
            {e.person ? <Avatar person={e.person} size={20} /> : <span className="grid size-5 shrink-0 place-items-center text-ink-3">{n.icon ? <n.icon size={14} /> : <CircleCheck size={14} />}</span>}
            <span className="min-w-0 flex-1">{e.caseNumber ? <Link href={`/app/requests/${e.caseNumber}?tab=activity`} className="line-clamp-2 break-words hover:underline">{body}</Link> : <span className="line-clamp-2 break-words">{body}</span>}{e.at && <time className="block text-xs text-ink-3">{time(e.at)}</time>}</span>
          </li>); })}
      </ol>
      <Link href="/app/journal" className="mt-4 block border-t border-line pt-3 text-ink-2 hover:text-ink">Open the journal</Link>
    </section>
  );
}
