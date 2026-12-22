import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getRecovery } from "@/server/queries";
import { ReceiptButtons } from "@/ui/case/case-actions";
import { Mark } from "@/ui/kit/bits";
import { PageHead, Wrap } from "@/ui/kit/page";
import { fullTime, money } from "@/ui/lib/format";
import { PAY } from "@/ui/payments/payments";
import { Recovery } from "@/ui/payments/recovery";
import { payments, workspace } from "@/ui/server";

export async function generateMetadata({ params }: PageProps<"/app/payments/[id]">): Promise<Metadata> {
  const id = decodeURIComponent((await params).id), p = (await payments()).find((r) => r.id === id);
  return { title: p ? `${money(p.amountCents)} to ${p.vendorName}` : "Payment", description: "Where this payment went, and whether it arrived." };
}

export default async function Page({ params }: PageProps<"/app/payments/[id]">) {
  const id = decodeURIComponent((await params).id);
  const ws = await workspace();
  const [rows, recovery] = await Promise.all([payments(), getRecovery(ws, id)]);
  const p = rows.find((r) => r.id === id) ?? notFound();
  const s = PAY[p.state];
  const facts: [string, React.ReactNode][] = [
    ["State", <Mark key="s" icon={s.icon} tone={s.tone}>{s.label}</Mark>], ["Account ending", <span key="a" className="num">{p.accountLast4}</span>],
    ["Sent", p.sentAt ? fullTime(p.sentAt) : "Not yet"], ["Ask if it arrived by", p.checkDueAt ? fullTime(p.checkDueAt) : "Not set"],
    ["Paid through", p.rail === "stripe_sandbox" ? "Stripe test bank" : "Practice bank"], ["Request", <Link key="r" href={`/app/requests/${p.caseNumber}`} className="num text-accent-ink hover:underline">{p.caseNumber}</Link>],
  ];
  return (
    <>
      <PageHead title={`${money(p.amountCents)} to ${p.vendorName}`} note={s.note}>{p.state === "sent" && <ReceiptButtons paymentId={p.id} />}</PageHead>
      <Wrap className="max-w-[920px]">
        {p.state === "sent" && <p className="mb-5 max-w-[68ch]"><span className="font-medium">Did it arrive?</span> <span className="text-ink-2">Ask {p.vendorName} on the number we already trust. A yes closes this payment. A no starts the recall right away.</span></p>}
        {recovery && <Recovery data={recovery} />}
        <dl className="mt-1 grid grid-cols-2 gap-x-8 gap-y-3 border-t border-line pt-5 sm:grid-cols-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd>{v}</dd></div>)}</dl>
      </Wrap>
    </>
  );
}
