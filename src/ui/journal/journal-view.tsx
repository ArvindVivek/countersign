"use client";
import { CircleCheck, CircleX, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { JournalView as Data } from "@/server/contracts";
import { ActorIcon, actorName, titleOf } from "@/ui/case/timeline";
import { Empty, Mark } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { PageHead } from "@/ui/kit/page";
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
      <PageHead title="Journal" note="Everything that happened, in order. Each entry is locked to the one before it, so a changed entry shows.">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter by request" value={only} onChange={(e) => setOnly(e.target.value)} className="h-8 max-w-60 rounded-md border border-line-strong bg-surface px-2 max-md:h-10"><option value="">All requests</option>{present.map((c) => <option key={c.id} value={c.id}>{c.number} {c.title}</option>)}</select>
          <Button busy={pending} onClick={() => start(() => { router.refresh(); setChecked(true); })}><ShieldCheck size={14} />Check the journal</Button>
        </div>
      </PageHead>
      <div role="status" className={cn("border-b border-line px-4 py-2 md:px-6", data.intact ? "bg-ok-soft" : "bg-bad-soft")}>
        {data.intact ? <Mark icon={CircleCheck} tone="ok" className="max-w-full"><span className="whitespace-normal">{checked && !pending ? "Checked again just now. " : ""}All {data.total.toLocaleString("en-US")} entries match their locks. Nothing was changed.</span></Mark>
          : <Mark icon={CircleX} tone="bad" className="max-w-full"><span className="whitespace-normal">Entry {data.brokenAtSeq} does not match its lock. Someone changed it, or something before it.</span></Mark>}
      </div>
      {!shown.length ? <Empty icon={ScrollText} title="No entries">Pick another request.</Empty> : (
        <>
        <div aria-hidden className="hidden grid-cols-[18px_130px_minmax(0,1fr)_60px_84px_128px] gap-x-3 border-b border-line bg-raised px-6 py-1.5 text-xs text-ink-3 lg:grid"><span className="col-span-2">Who</span><span>What happened</span><span className="text-right">Request</span><span className="text-right">Lock</span><span className="text-right">When</span></div>
        <ul>
          {shown.map((e) => { const n = e.caseId ? numberOf.get(e.caseId) : undefined; return (
            <li key={e.id} className={cn("grid grid-cols-[18px_minmax(0,1fr)_auto] items-start gap-x-3 border-b border-line px-4 py-1.5 md:px-6 lg:grid-cols-[18px_130px_minmax(0,1fr)_60px_84px_128px]", e.seq === data.brokenAtSeq && "bg-bad-soft")}>
              <span className="pt-px"><ActorIcon id={e.actor} people={shell.people} /></span>
              <span className="truncate font-medium max-lg:hidden">{actorName(e.actor, shell.people)}</span>
              <span className="min-w-0 break-words"><span className="font-medium lg:hidden">{actorName(e.actor, shell.people)} </span>{titleOf(e, shell.people)}</span>
              <span className="text-right max-lg:hidden">{n && <Link data-row="" href={`/app/requests/${n}`} className="num text-ink-2 hover:text-ink hover:underline">{n}</Link>}</span>
              <span className="num text-right text-ink-3 max-lg:hidden" title={`Lock ${e.hash}`}>{e.hash.slice(0, 8)}</span>
              <time className="text-right text-xs leading-5 text-ink-3">{time(e.at)}</time>
            </li>); })}
        </ul>
        </>
      )}
      {data.entries.length < data.total && <p className="px-4 py-3 text-ink-3 md:px-6">Showing the newest {data.entries.length} of {data.total.toLocaleString("en-US")}. The check covers all of them.</p>}
    </>
  );
}
