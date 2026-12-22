import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVendorView } from "@/server/queries";
import { ContactChain } from "@/ui/chain/contact-chain";
import { RulingMark, Section } from "@/ui/kit/bits";
import { PageHead, Wrap } from "@/ui/kit/page";
import { dayYear, dollars, money, plural } from "@/ui/lib/format";
import { KIND } from "@/ui/lib/meta";
import { PaymentList } from "@/ui/payments/payments";
import { vendors, workspace } from "@/ui/server";
import { AccountHistory, BeliefSlider } from "@/ui/vendors/vendors";

export async function generateMetadata({ params }: PageProps<"/app/vendors/[id]">): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  return { title: (await vendors()).find((v) => v.id === id)?.name ?? "Vendor", description: "How we know this vendor, where we pay them, and what we believed on any day." };
}

export default async function Page({ params }: PageProps<"/app/vendors/[id]">) {
  const v = (await getVendorView(await workspace(), decodeURIComponent((await params).id))) ?? notFound();
  return (
    <>
      <PageHead title={v.row.name} note={`${v.row.trade}. With us since ${dayYear(v.row.since)}, ${dollars(v.row.paidCents)} paid so far.`} />
      <Wrap className="max-w-[980px] py-0">
        <Section title="How we know them" note="A new contact only counts if we confirmed it through one we already trusted." className="border-t-0"><ContactChain contacts={v.contacts} /></Section>
        <Section title="Bank accounts over time"><AccountHistory accounts={v.accounts} /></Section>
        <Section title="What we believed, and when" note="Drag back to any day. Facts keep their dates, so a lie found later can be traced."><BeliefSlider facts={v.facts} accounts={v.accounts} contacts={v.contacts} /></Section>
        <Section title={plural(v.cases.length, "request")}>
          <ul>{v.cases.map((c) => { const K = KIND[c.kind]; return (
            <li key={c.id}><Link href={`/app/requests/${c.number}`} data-row="" className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-1.5 hover:bg-hover max-md:min-h-10 sm:grid-cols-[16px_44px_minmax(0,1fr)_120px_120px]">
              <K.icon size={14} className="text-ink-3" /><span className="num text-ink-3 max-sm:hidden">{c.number}</span><span className="truncate">{c.title}</span><RulingMark ruling={c.ruling} className="max-sm:hidden" /><span className="num text-right">{c.amountCents > 0 ? money(c.amountCents) : ""}</span>
            </Link></li>); })}</ul>
        </Section>
        <Section title={plural(v.payments.length, "payment")}><PaymentList rows={v.payments} showVendor={false} flush /></Section>
      </Wrap>
    </>
  );
}
