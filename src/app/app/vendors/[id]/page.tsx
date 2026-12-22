import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVendorView } from "@/server/queries";
import { ContactChain } from "@/ui/chain/contact-chain";
import { Section, Stat } from "@/ui/kit/bits";
import { PageHead, Wrap } from "@/ui/kit/page";
import { SealMark } from "@/ui/kit/seal";
import { dayYear, dollars, money, plural } from "@/ui/lib/format";
import { KIND } from "@/ui/lib/meta";
import { PaymentList } from "@/ui/payments/payments";
import { vendors, workspace } from "@/ui/server";
import { AccountHistory, BeliefSlider, Monogram } from "@/ui/vendors/vendors";

export async function generateMetadata({ params }: PageProps<"/app/vendors/[id]">): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  return { title: (await vendors()).find((v) => v.id === id)?.name ?? "Vendor", description: "How we know this vendor, where we pay them, and what we believed on any day." };
}

export default async function Page({ params }: PageProps<"/app/vendors/[id]">) {
  const v = (await getVendorView(await workspace(), decodeURIComponent((await params).id))) ?? notFound();
  return (
    <>
      <PageHead title={<span className="flex items-center gap-3"><Monogram name={v.row.name} size={32} />{v.row.name}</span>} />
      <Wrap className="max-w-[1020px]">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><Stat label="Paid so far" value={dollars(v.row.paidCents)} /><Stat label="With us since" value={dayYear(v.row.since)} /><Stat label="Trade" value={v.row.trade} className="max-lg:hidden" /></div>
        <Section title="How we know them" note="A new contact counts only if an older one confirmed it."><ContactChain contacts={v.contacts} /></Section>
        <Section title="Bank accounts over time"><AccountHistory accounts={v.accounts} /></Section>
        <Section title="What we believed, and when" note="Drag back to any day."><BeliefSlider facts={v.facts} accounts={v.accounts} contacts={v.contacts} /></Section>
        <Section title={plural(v.cases.length, "request")}>
          <ul>{v.cases.map((c) => { const K = KIND[c.kind]; return (
            <li key={c.id}><Link href={`/app/requests/${c.number}`} data-row="" className="grid -mx-3 min-h-11 grid-cols-[18px_minmax(0,1fr)_auto_auto] items-center gap-x-3 rounded-lg px-3 hover:bg-hover">
              <SealMark ruling={c.ruling} size={17} /><span className="truncate">{c.title}</span><K.icon size={14} className="text-ink-3 max-sm:hidden" /><span className="w-24 text-right tabular-nums">{c.amountCents > 0 ? money(c.amountCents) : ""}</span>
            </Link></li>); })}</ul>
        </Section>
        <Section title={plural(v.payments.length, "payment")}><div className="-mx-5 -mb-3"><PaymentList rows={v.payments} showVendor={false} /></div></Section>
      </Wrap>
    </>
  );
}
