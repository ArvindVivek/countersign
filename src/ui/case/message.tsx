import { Paperclip, ScanText, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { ReaderOutput } from "@/core/types";
import type { CaseView } from "@/server/contracts";
import { cn, fullTime, money, phone } from "@/ui/lib/format";
import { KIND } from "@/ui/lib/meta";

const FIELD: Record<string, string> = {
  kind: "Type", vendorName: "Vendor", senderName: "Sender", invoiceNumber: "Invoice", orderNumber: "Order", amountCents: "Amount", accountLast4: "Account ending",
  bankName: "Bank", newPhone: "New phone", newEmail: "New email", asksForUrgency: "Urgency", plantedInstruction: "Planted instruction",
};
interface Range { from: number; to: number; field: string }

function ranges(body: string, read: ReaderOutput | null): Range[] {
  if (!read) return [];
  const low = body.toLowerCase();
  const all = [...(read.plantedInstruction ? [{ field: "plantedInstruction", quote: read.plantedInstruction }] : []), ...read.quotes]
    .flatMap(({ field, quote }) => { const q = quote.trim(); const at = q ? low.indexOf(q.toLowerCase()) : -1; return at < 0 ? [] : [{ from: at, to: at + q.length, field }]; });
  const kept: Range[] = [];
  // A planted instruction wins any overlap: it is the one a person must see.
  for (const r of all) if (!kept.some((k) => r.from < k.to && k.from < r.to)) kept.push(r);
  return kept.sort((a, b) => a.from - b.from);
}

function Marked({ body, read }: { body: string; read: ReaderOutput | null }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const r of ranges(body, read)) {
    out.push(body.slice(at, r.from));
    const planted = r.field === "plantedInstruction";
    out.push(
      <mark key={r.from} title={FIELD[r.field] ?? r.field} className={cn("rounded-sm box-decoration-clone px-0.5 text-ink", r.field === "newPhone" && "whitespace-nowrap", planted ? "bg-bad-soft decoration-bad underline decoration-wavy underline-offset-2" : "bg-accent-soft")}>
        {body.slice(r.from, r.to)}
      </mark>,
    );
    at = r.to;
  }
  out.push(body.slice(at));
  return <>{out}</>;
}

export function MessageView({ message: m }: { message: NonNullable<CaseView["message"]> }) {
  const r = m.read;
  const facts: [string, string | null][] = r ? [
    ["Type", r.kind === "none" ? "Not a request" : KIND[r.kind].label], ["Vendor", r.vendorName], ["Sender", r.senderName], ["Amount", r.amountCents === null ? null : money(r.amountCents)],
    ["Invoice", r.invoiceNumber], ["Order", r.orderNumber], ["Bank", r.bankName], ["Account ending", r.accountLast4], ["New phone", r.newPhone && phone(r.newPhone)], ["New email", r.newEmail],
    ["Pushes for speed", r.asksForUrgency ? "Yes" : null],
  ] : [];
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-4 @min-[640px]:grid-cols-[minmax(0,1fr)_248px]">
        <div className="card min-w-0 p-5">
          <p className="text-lg font-semibold break-words">{m.subject}</p>
          <p className="break-words text-ink-2">{m.fromName} <span className="text-ink-3">{m.channel === "portal" ? "through the vendor portal" : m.fromAddr}, {fullTime(m.receivedAt)}</span></p>
          {r?.plantedInstruction && <p className="mt-2 flex items-start gap-1.5 text-bad"><ShieldAlert size={14} className="mt-[3px]" />This email tries to give orders to our software. It was shown to you and ignored.</p>}
          <div className="mt-4 max-w-[68ch] border-t border-line pt-4 text-base leading-6 break-words whitespace-pre-wrap"><Marked body={m.body} read={r} /></div>
          {m.attachments.map((a) => (
            <details key={a.name} className="mt-2 max-w-[68ch]"><summary className="flex w-fit items-center gap-1.5 text-ink-2 hover:text-ink max-md:min-h-10"><Paperclip size={14} />{a.name}</summary><pre className="mt-1 rounded-md bg-raised p-3 font-sans break-words whitespace-pre-wrap text-ink-2">{a.text}</pre></details>
          ))}
        </div>
        {r && (
          <div className="card min-w-0 p-4">
            <h3 className="mb-2 flex items-center gap-1.5 text-ink-3"><ScanText size={14} />What the Reader took from it</h3>
            <dl className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1.5">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-2">{k}</dt><dd className={cn("break-words", k === "New phone" && "whitespace-nowrap")}>{v}</dd></div>)}</dl>
          </div>
        )}
      </div>
    </div>
  );
}
