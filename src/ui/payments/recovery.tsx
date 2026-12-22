"use client";
import { Building2, ContactRound, Copy, Landmark, Link2Off, Printer, Snowflake, Undo2, type LucideIcon } from "lucide-react";
import type { UnwindItem } from "@/core/types";
import type { RecoveryView } from "@/server/contracts";
import { Section } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { toast } from "@/ui/kit/toast";
import { cn, fullTime, money, time } from "@/ui/lib/format";
import { useNow } from "@/ui/shell/context";

const WINDOW = 72 * 3600_000;

/** Async, so a browser with no clipboard at all lands in the same catch as one that refuses. */
async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); toast("Copied the recall packet"); }
  catch (e) { console.warn(e); toast("Your browser blocked the copy. Use Print instead.", "bad"); }
}

export function Recovery({ data }: { data: RecoveryView }) {
  const now = useNow();
  const left = Math.max(0, Date.parse(data.deadlineAt) - Date.parse(now));
  const h = Math.floor(left / 3600_000), m = Math.floor((left % 3600_000) / 60_000);
  const used = Math.min(1, 1 - left / WINDOW);
  const frozen = data.unwind.filter((u) => u.action === "freeze" || u.action === "recall");
  return (
    <>
      <section className="rounded-lg border border-risk px-4 py-4">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <div><p className="text-2xl font-semibold tabular-nums">{left ? `${h} h ${String(m).padStart(2, "0")} min left` : "The 72 hours are over"}</p><p className="text-ink-2">Banks can most often pull money back within 72 hours of sending it. This runs until {fullTime(data.deadlineAt)}.</p></div>
        </div>
        <div className="relative mt-3 h-2 rounded-full bg-selected" role="img" aria-label={`${Math.round(used * 72)} of 72 hours used`}><div className="absolute inset-y-0 left-0 rounded-full bg-risk" style={{ width: `${Math.max(1, used * 100)}%` }} /></div>
        <div className="mt-1 flex justify-between text-xs text-ink-3"><span>Sent</span><span>24 h</span><span>48 h</span><span>72 h</span></div>
      </section>
      {frozen.length > 0 && (
        <Section title="Stopped right away" className="mt-5">
          <ul className="grid grid-cols-1 gap-1.5">{frozen.map((f) => <li key={f.id} className="flex items-center gap-2">{f.action === "freeze" ? <Snowflake size={14} className="text-warn" /> : <Undo2 size={14} className="text-risk" />}<span className="min-w-0 flex-1 truncate">{f.label}</span><span className="text-ink-2">{f.action === "freeze" ? "Frozen" : "Recall asked"}</span>{f.amountCents !== undefined && !f.label.includes(money(f.amountCents)) && <span className="num w-28 text-right">{money(f.amountCents)}</span>}</li>)}</ul>
        </Section>
      )}
      <Section title="What rested on the lie" note="When one fact turns out false, everything built on it falls too."><Tree items={data.unwind} /></Section>
      <Section title="Recall packet" note="What the bank’s fraud desk will ask for, ready to send."
        aside={<div className="flex gap-2"><Button size="sm" onClick={() => copy(data.packet.text)}><Copy size={14} />Copy</Button><Button size="sm" onClick={() => window.print()}><Printer size={14} />Print</Button></div>}>
        <div data-print className="rounded-lg border border-line-strong p-5">
          <h3 className="text-base font-semibold">{data.packet.title}</h3>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)]">{data.packet.lines.map((l) => <div key={l.label} className="contents"><dt className="text-ink-2">{l.label}</dt><dd className="break-words max-sm:mb-1.5">{l.value}</dd></div>)}</dl>
          <h4 className="mt-5 font-medium">What happened</h4>
          <ol className="mt-1 grid gap-1">{data.packet.timeline.map((t, i) => <li key={i} className="grid grid-cols-1 gap-x-4 sm:grid-cols-[164px_minmax(0,1fr)]"><time className="text-ink-2">{time(t.at)}</time><span>{t.text}</span></li>)}</ol>
        </div>
      </Section>
    </>
  );
}

const ICON: Record<UnwindItem["kind"], LucideIcon> = { fact: Building2, contact: ContactRound, account: Landmark, payment: Undo2 };
const ACTION: Record<UnwindItem["action"], { text: string; cls: string }> = {
  no_longer_trusted: { text: "No longer trusted", cls: "text-bad" }, recall: { text: "Ask for it back", cls: "text-risk" }, freeze: { text: "Frozen", cls: "text-warn" }, review: { text: "Needs a look", cls: "text-warn" },
};

function Tree({ items }: { items: UnwindItem[] }) {
  if (!items.length) return <p className="text-ink-2">Nothing else rested on it.</p>;
  const ids = new Set(items.map((i) => i.id));
  const branch = (parent: string | null) => items.filter((i) => (parent === null ? !ids.has(i.because) || i.because === i.id : i.because === parent && i.id !== parent));
  const render = (list: UnwindItem[], root?: boolean) => (
    <ul className={cn(!root && "ml-[13px]")}>
      {list.map((i, n) => {
        const Icon = i.kind === "fact" ? Link2Off : ICON[i.kind];
        const kids = branch(i.id);
        const last = n === list.length - 1;
        return (
          <li key={i.id} className={cn("relative", !root && "pl-6")}>
            {!root && <><i aria-hidden className={cn("absolute top-0 left-0 border-l border-line-strong", last ? "h-[18px]" : "h-full")} /><i aria-hidden className="absolute top-[18px] left-0 w-5 border-t border-line-strong" /></>}
            <div className="flex items-start gap-2.5 py-1">
              <span className="grid size-[26px] shrink-0 place-items-center rounded-md border border-line-strong bg-surface text-ink-2"><Icon size={14} /></span>
              <p className="min-w-0 pt-[3px]"><span className="break-words">{i.label}</span>{i.amountCents !== undefined && !i.label.includes(money(i.amountCents)) && <span className="num ml-2">{money(i.amountCents)}</span>}<span className={cn("ml-2", ACTION[i.action].cls)}>{ACTION[i.action].text}</span></p>
            </div>
            {kids.length > 0 && render(kids)}
          </li>
        );
      })}
    </ul>
  );
  return render(branch(null), true);
}
