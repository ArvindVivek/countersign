import { ArrowRightLeft, Banknote, CircleCheck, Hourglass, Landmark, Snowflake, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { PaymentRow } from "@/server/contracts";
import { Empty, Mark, Stat } from "@/ui/kit/bits";
import { Tip } from "@/ui/kit/overlay";
import { ListCard, Wrap } from "@/ui/kit/page";
import { cn, day, dollars, money } from "@/ui/lib/format";
import { TONE_TEXT, type Tone } from "@/ui/lib/meta";

export const PAY: Record<PaymentRow["state"], { label: string; tone: Tone; icon: LucideIcon; note: string }> = {
  waiting: { label: "Waiting", tone: "idle", icon: Hourglass, note: "Approved and not sent yet." },
  sent: { label: "Sent, did it arrive?", tone: "warn", icon: Banknote, note: "The money left. The vendor has not said it arrived." },
  arrived: { label: "Arrived", tone: "ok", icon: CircleCheck, note: "The vendor confirmed it arrived." },
  doubted: { label: "Never arrived", tone: "risk", icon: TriangleAlert, note: "The vendor says it never came. The clock is running." },
  recalled: { label: "Recalled", tone: "idle", icon: Undo2, note: "We asked the bank to send it back." },
  frozen: { label: "Frozen", tone: "warn", icon: Snowflake, note: "Held until someone checks it." },
};
const ORDER: PaymentRow["state"][] = ["doubted", "frozen", "sent", "waiting", "recalled", "arrived"];

const ACTIVE: PaymentRow["state"][] = ["doubted", "frozen", "sent", "waiting"];
const byState = (rows: PaymentRow[]) => [...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.sentAt ?? "9").localeCompare(a.sentAt ?? "9"));

/** Money still on its way gets a card. Money that arrived is one quiet list. */
export function PaymentsView({ rows }: { rows: PaymentRow[] }) {
  if (!rows.length) return <Empty icon={ArrowRightLeft} title="No payments yet">One appears once a request is proven.</Empty>;
  const sum = (...s: PaymentRow["state"][]) => rows.filter((r) => s.includes(r.state)).reduce((n, r) => n + r.amountCents, 0);
  const moving = byState(rows.filter((r) => ACTIVE.includes(r.state))), rest = rows.filter((r) => !ACTIVE.includes(r.state));
  const missing = sum("doubted");
  return (
    <Wrap className="gap-7">
      <div data-tour="payments" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Arrived" value={dollars(sum("arrived"))}><CircleCheck size={30} className="text-ok md:max-lg:hidden" /></Stat>
        <Stat label="On its way" value={dollars(sum("sent", "waiting"))}><Banknote size={30} className="text-ink-3 md:max-lg:hidden" /></Stat>
        <Stat label="Missing" value={dollars(missing)} tone={missing ? "risk" : undefined}><TriangleAlert size={30} className={cn("md:max-lg:hidden", missing ? "text-risk" : "text-ink-3")} /></Stat>
      </div>
      {moving.length > 0 && (
        <section aria-label="Not settled yet">
          <h2 className="mb-2.5 px-1 font-medium">Not settled yet <span className="ml-1 text-ink-3 tabular-nums">{moving.length}</span></h2>
          <ul className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", moving.length % 3 !== 1 && "xl:grid-cols-3")}>{moving.map((p) => { const s = PAY[p.state]; return (
            <li key={p.id} className="min-w-0"><Link href={`/app/payments/${p.id}`} data-row="" className="card card-press block p-4">
              <span className="flex items-center justify-between gap-3"><span className="min-w-0 text-ink-2">{p.vendorName}</span><Mark icon={s.icon} tone={s.tone} className="shrink-0 text-xs font-medium">{s.label}</Mark></span>
              <span className="mt-2 block text-2xl font-semibold tracking-tight tabular-nums">{money(p.amountCents)}</span>
              <Trip state={p.state} last4={p.accountLast4} />
            </Link></li>); })}</ul>
        </section>
      )}
      {rest.length > 0 && <section aria-label="Settled"><h2 className="mb-2.5 px-1 font-medium">Settled <span className="ml-1 text-ink-3 tabular-nums">{rest.length}</span></h2><ListCard><PaymentList rows={rest} /></ListCard></section>}
    </Wrap>
  );
}

/** Where the money is between our bank and theirs. */
function Trip({ state, last4 }: { state: PaymentRow["state"]; last4: string }) {
  const lost = state === "doubted", at = state === "waiting" || state === "frozen" ? 0 : lost ? 50 : 62;
  return (
    <span className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-2 text-xs text-ink-3">
      <Landmark size={14} />
      <span className="relative h-px bg-line-strong"><i className={cn("absolute inset-y-0 left-0", lost ? "bg-risk" : "bg-ok")} style={{ width: `${at}%` }} /><i className={cn("absolute top-1/2 size-2 -translate-1/2 rounded-full ring-4", lost ? "bg-risk ring-risk/20" : at ? "bg-ok ring-ok/20" : "bg-ink-3 ring-ink/10")} style={{ left: `${Math.max(3, at)}%` }} /></span>
      <span className="flex items-center gap-1.5"><Landmark size={14} />{last4}</span>
    </span>
  );
}

export function PaymentList({ rows, showVendor = true }: { rows: PaymentRow[]; showVendor?: boolean }) {
  if (!rows.length) return <p className="px-5 py-4 text-ink-2">Nothing paid yet.</p>;
  return (
    <ul>
      {byState(rows).map((p) => { const s = PAY[p.state]; return (
        <li key={p.id}>
          <Link href={`/app/payments/${p.id}`} data-row="" className="flex min-h-12 items-center gap-3 border-b border-line px-5 py-2 outline-offset-[-2px] transition-colors hover:bg-hover">
            <Tip text={s.label}><s.icon size={16} className={TONE_TEXT[s.tone]} /></Tip>
            <span className="min-w-0 flex-1 truncate font-medium">{showVendor ? p.vendorName : s.label}</span>
            <span className="text-ink-3 max-sm:hidden">Account {p.accountLast4}</span>
            <span className="w-16 text-right text-ink-3 max-sm:hidden">{p.sentAt ? day(p.sentAt) : "Not yet"}</span>
            <span className="w-28 text-right tabular-nums">{money(p.amountCents)}</span>
          </Link>
        </li>); })}
    </ul>
  );
}
