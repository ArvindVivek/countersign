import { ArrowRight, Check, CircleDashed, Landmark, X } from "lucide-react";
import type { AccountView, CardView, CaseRow } from "@/server/contracts";
import { cn, dayYear, plural } from "@/ui/lib/format";

const Account = ({ title, a, tone }: { title: string; a: AccountView; tone?: string }) => (
  <div className="min-w-0 flex-1 rounded-lg border border-line bg-raised px-4 py-3">
    <p className={cn("text-xs", tone ?? "text-ink-3")}>{title}</p>
    <p className="mt-1.5 flex items-center gap-2 text-lg font-semibold"><Landmark size={14} className="text-ink-3" /><span className="truncate">{a.bankName}</span></p>
    <p><span className="text-ink-2">Ending </span><span className="num">{a.last4}</span></p>
    <p className="text-xs text-ink-3">{a.timesPaid ? `Paid ${plural(a.timesPaid, "time")} since ${dayYear(a.since)}` : `Never paid. First seen ${dayYear(a.since)}`}</p>
  </div>
);

/** What would happen, worked out on a copy of the books. */
export function ApprovalCard({ card, row }: { card: CardView; row: CaseRow }) {
  const { goesTo } = card;
  return (
    <div className="@container card overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4 pb-3">
        <p className="min-w-0 text-lg font-semibold break-words">{card.headline}</p>
        {row.kind === "contact_change" && <p className="w-full min-w-0 break-words text-ink-2">Everything this would add: {row.title}</p>}
      </div>
      {goesTo && (
        <div className="flex items-center gap-3 border-b border-line px-5 pb-5 @max-[420px]:flex-col @max-[420px]:items-stretch">
          {goesTo.isNew ? (
            <>
              {goesTo.onFile && <><Account title="On file today" a={goesTo.onFile} /><ArrowRight size={16} className="text-ink-3 @max-[420px]:rotate-90 @max-[420px]:self-center" /></>}
              <Account title="New account they asked for" a={goesTo.account} tone="font-medium text-risk" />
            </>
          ) : <Account title="Goes to the account on file" a={goesTo.account} tone="font-medium text-ok" />}
        </div>
      )}
      <div className="grid grid-cols-1 border-b border-line @min-[520px]:grid-cols-2 @min-[520px]:divide-x divide-line">
        <div className="px-5 py-4">
          <h3 className="mb-1 text-ink-3">What is proven</h3>
          {card.proven.length ? <ul className="grid grid-cols-1 gap-1.5">{card.proven.map((p, i) => <li key={i} className="flex gap-2"><Check size={14} className="mt-[3px] text-ok" /><span className="min-w-0 break-words">{p.text} <span className="text-ink-3">by {p.by}</span></span></li>)}</ul> : <p className="text-ink-2">Nothing yet.</p>}
        </div>
        <div className="px-5 py-4 @max-[519px]:border-t @max-[519px]:border-line">
          <h3 className="mb-1 text-ink-3">{row.ruling === "contradicted" ? "What speaks against it" : "What is missing"}</h3>
          {card.missing.length ? <ul className="grid grid-cols-1 gap-1.5">{card.missing.map((m, i) => <li key={i} className="flex gap-2">{row.ruling === "contradicted" ? <X size={14} className="mt-[3px] text-bad" /> : <CircleDashed size={14} className="mt-[3px] text-warn" />}<span className="min-w-0 break-words">{m}</span></li>)}</ul> : <p className="text-ink-2">Nothing.</p>}
        </div>
      </div>
      {card.changes.length > 0 && (
        <table className="w-full table-fixed border-b border-line text-left">
          <thead><tr className="text-xs text-ink-3"><th className="px-5 pt-3 pb-1 font-normal">If approved</th><th className="px-2 pt-2.5 pb-1 font-normal">Before</th><th className="px-5 pt-3 pb-1 font-normal">After</th></tr></thead>
          <tbody>{card.changes.map((c) => <tr key={c.label} className="align-top last:[&>td]:pb-3"><td className="px-5 py-1 text-ink-2">{c.label}</td><td className="px-2 py-1 break-words">{c.before}</td><td className={cn("px-5 py-1 break-words", c.before !== c.after && "font-medium")}>{c.after}</td></tr>)}</tbody>
        </table>
      )}
      <div className="grid grid-cols-1 gap-1.5 px-5 py-4 text-ink-2">
        {card.senderClaims && <p>The sender claims: <q className="text-ink">{card.senderClaims}</q></p>}
        <p>{card.whoCouldFake}</p>
        {!card.canApprove && card.whyNot && <p className="text-warn">{card.whyNot}</p>}
      </div>
    </div>
  );
}
