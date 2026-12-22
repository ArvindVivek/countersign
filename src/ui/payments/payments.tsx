import { ArrowRightLeft, Banknote, CircleCheck, Hourglass, Snowflake, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { PaymentRow } from "@/server/contracts";
import { Empty, Mark } from "@/ui/kit/bits";
import { cn, day, money } from "@/ui/lib/format";
import type { Tone } from "@/ui/lib/meta";

export const PAY: Record<PaymentRow["state"], { label: string; tone: Tone; icon: LucideIcon; note: string }> = {
  waiting: { label: "Waiting", tone: "idle", icon: Hourglass, note: "Approved and not sent yet." },
  sent: { label: "Sent, did it arrive?", tone: "warn", icon: Banknote, note: "The money left. The vendor has not said it arrived." },
  arrived: { label: "Arrived", tone: "ok", icon: CircleCheck, note: "The vendor confirmed it arrived." },
  doubted: { label: "Never arrived", tone: "risk", icon: TriangleAlert, note: "The vendor says it never came. The clock is running." },
  recalled: { label: "Recalled", tone: "idle", icon: Undo2, note: "We asked the bank to send it back." },
  frozen: { label: "Frozen", tone: "warn", icon: Snowflake, note: "Held until someone checks it." },
};
const ORDER: PaymentRow["state"][] = ["doubted", "frozen", "sent", "waiting", "recalled", "arrived"];

export function PaymentList({ rows, showVendor = true, flush }: { rows: PaymentRow[]; showVendor?: boolean; flush?: boolean }) {
  if (!rows.length) return <Empty icon={ArrowRightLeft} title="No payments yet">A payment shows up here once a request is proven and released.</Empty>;
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.sentAt ?? "9").localeCompare(a.sentAt ?? "9"));
  const cols = showVendor ? "@min-[720px]:grid-cols-[minmax(0,2fr)_130px_minmax(0,1.4fr)_110px_110px_90px]" : "@min-[720px]:grid-cols-[130px_minmax(0,1.4fr)_110px_110px_90px]";
  return (
    <div className="@container">
      <div aria-hidden className={cn("hidden gap-x-4 border-b border-line bg-raised px-4 py-1.5 text-xs text-ink-3 md:px-6 @min-[720px]:grid", cols, flush && "bg-transparent px-0 md:px-0")}>
        {showVendor && <span>Vendor</span>}<span className="text-right">Amount</span><span>State</span><span>Account ending</span><span>Sent</span><span className="text-right">Request</span>
      </div>
      <ul>
        {sorted.map((p) => { const s = PAY[p.state]; return (
          <li key={p.id}>
            <Link href={`/app/payments/${p.id}`} data-row="" className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-line px-4 py-2 outline-offset-[-2px] hover:bg-hover md:px-6", cols, flush && "px-0 md:px-0")}>
              {showVendor && <span className="truncate font-medium">{p.vendorName}</span>}
              <span className="num text-right">{money(p.amountCents)}</span>
              <Mark icon={s.icon} tone={s.tone}>{s.label}</Mark>
              <span className="text-ink-2 @max-[719px]:text-right"><span className="@min-[720px]:hidden">Account </span><span className="num">{p.accountLast4}</span></span>
              <span className="hidden text-ink-2 @min-[720px]:block">{p.sentAt ? day(p.sentAt) : "Not yet"}</span>
              <span className="num hidden text-right text-ink-3 @min-[720px]:block">{p.caseNumber}</span>
            </Link>
          </li>); })}
      </ul>
    </div>
  );
}
