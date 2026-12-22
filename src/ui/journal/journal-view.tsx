"use client";
import { Lock, LockOpen, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { JournalView as Data } from "@/server/contracts";
import { ActorIcon, actorName, titleOf } from "@/ui/case/timeline";
import { Empty, Tile } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { Tip } from "@/ui/kit/overlay";
import { ListCard, PageHead, Wrap } from "@/ui/kit/page";
import { cn, time } from "@/ui/lib/format";
import { useShell } from "@/ui/shell/context";

export function JournalView({ data }: { data: Data }) {
  const { cases, shell } = useShell();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(false);
  const [only, setOnly] = useState("");
  const numberOf = new Map(cases.map((c) => [c.id, c.number]));
  const present = cases.filter((c) => data.entries.some((e) => e.caseId === c.id));
  const shown = only ? data.entries.filter((e) => e.caseId === only) : data.entries;
  return (
    <>
      <PageHead title="Journal">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter by request" value={only} onChange={(e) => setOnly(e.target.value)} className="h-9 max-w-52 rounded-lg border border-line bg-raised px-2.5 max-md:h-10"><option value="">All requests</option>{present.map((c) => <option key={c.id} value={c.id}>{c.number} {c.title}</option>)}</select>
          <Button look="primary" busy={pending} onClick={() => start(() => { router.refresh(); setChecked(true); })}>{!pending && <ShieldCheck size={14} />}Check the journal</Button>
        </div>
      </PageHead>
      <Wrap className="gap-6">
        <section role="status" className={cn("card relative overflow-hidden p-5 md:px-6", !data.intact && "border-bad")}>
          <i aria-hidden className={cn("pointer-events-none absolute -top-28 -left-16 size-72 rounded-full opacity-[0.15] blur-3xl", data.intact ? "bg-ok" : "bg-bad")} />
          <div className="relative flex items-center gap-4">
            <Tile icon={data.intact ? Lock : LockOpen} size={44} className={data.intact ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"} />
            <div className="min-w-0"><p className="text-xl font-semibold tracking-tight">{data.intact ? "Nothing was changed" : `Entry ${data.brokenAtSeq} was changed`}</p>
              <p className="text-base text-ink-2">{data.intact ? `${checked && !pending ? "Checked again just now. " : ""}All ${data.total.toLocaleString("en-US")} entries still fit the one before.` : "It no longer fits the entry before it."}</p></div>
          </div>
          {/* Each entry is a link in one chain. A changed one shows as a gap. */}
          <div aria-hidden className="relative mt-5 flex gap-[3px] overflow-hidden">{[...data.entries].reverse().slice(-90).map((e) => <i key={e.id} className={cn("h-6 min-w-[3px] flex-1 rounded-full", e.seq === data.brokenAtSeq ? "bg-bad" : data.brokenAtSeq !== null && e.seq > data.brokenAtSeq ? "bg-bad/25" : shell.people.some((p) => p.id === e.actor) ? "bg-ok" : "bg-ok/30")} />)}</div>
        </section>
        {!shown.length ? <Empty icon={ScrollText} title="No entries">Pick another request.</Empty> : (
          <ListCard>
            <ul>
              {shown.map((e) => { const n = e.caseId ? numberOf.get(e.caseId) : undefined; return (
                <li key={e.id}><div className={cn("flex min-h-11 items-center gap-3 border-b border-line px-5 py-2", e.seq === data.brokenAtSeq && "bg-bad-soft")}>
                  <ActorIcon id={e.actor} people={shell.people} />
                  <span className="min-w-0 flex-1 break-words"><span className="font-medium">{actorName(e.actor, shell.people)}</span> <span className="text-ink-2">{titleOf(e, shell.people)}</span></span>
                  {n && <Link data-row="" href={`/app/requests/${n}`} className="num text-ink-3 hover:text-ink hover:underline max-sm:hidden">{n}</Link>}
                  <Tip text={`Lock ${e.hash.slice(0, 16)}`}><span className="text-ink-3 max-md:hidden"><Lock size={12} /></span></Tip>
                  <time className="w-28 shrink-0 text-right text-xs text-ink-3 max-sm:w-auto">{time(e.at)}</time>
                </div></li>); })}
            </ul>
          </ListCard>
        )}
        {data.entries.length < data.total && <p className="text-center text-ink-3">The newest {data.entries.length} of {data.total.toLocaleString("en-US")}. The check covers all of them.</p>}
      </Wrap>
    </>
  );
}
