import { ChevronDown, PhoneCall } from "lucide-react";
import type { ReactNode } from "react";
import type { BenchView } from "@/server/contracts";
import { cn, dollars } from "@/ui/lib/format";
import { Bars, CountUp, Rise, Shields, WrongCall } from "./art";
import { Actions, Heading, SHELL, Source, Text } from "./parts";

const TIMELINE = "https://www.wlox.com/2026/11/11/anatomy-fraud-mobile-releases-detailed-timeline-showing-how-fraudsters-got-147-million/";
const FOX = "https://www.fox10tv.com/2026/11/06/employees-mobile-fraud-case-should-have-spotted-subtle-differences-email-addresses-mayor-says/";
const ZAPIER = "https://zapier.com/blog/ai-agents-survey/";

const STEPS = [
  ["May", "An impostor asks to update the contractor’s bank details."],
  ["June, July", "The record changes twice more."],
  ["October 2", "The city orders the $14.7 million payment."],
  ["October 7", "The real contractor says it was never paid."],
] as const;

export function MobileStory() {
  return (
    <section id="mobile" className="scroll-mt-20 py-16 md:py-24">
      <div className={SHELL}>
        <div className="grid items-center gap-8 md:grid-cols-2 md:gap-14">
          <div><Heading>Mobile, Alabama paid <span className="whitespace-nowrap text-risk"><CountUp to={14.7} digits={1} prefix="$" suffix=" million" /></span> to an impostor.</Heading>
            <Text className="mt-4">Someone did call to check. They used the number in the email.</Text></div>
          <WrongCall />
        </div>
        <ol className="relative mt-14 grid gap-8 md:grid-cols-4 md:gap-6">
          <i aria-hidden className="absolute bg-linear-to-r from-line-strong to-risk max-md:top-2 max-md:bottom-[70px] max-md:left-[7px] max-md:w-px max-md:bg-linear-to-b md:top-[7px] md:right-[calc(25%-18px)] md:left-0 md:h-px" />
          {STEPS.map(([date, text], i) => (
            <Rise as="li" key={date} delay={i * 0.18} className="relative max-md:pl-9">
              <i aria-hidden className={cn("block size-[15px] rounded-full border-2 bg-canvas max-md:absolute max-md:top-1 max-md:left-0", i > 1 ? "border-risk" : "border-ink-3", i === 3 && "animate-pulse bg-risk shadow-[0_0_28px_2px_var(--c-risk)]")} />
              <h3 className="text-[15px] text-ink-3 md:mt-5">{date}, 2026</h3>
              <p className="mt-1 text-[17px] leading-6 text-pretty">{text}</p>
              {i === 0 && <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-phone/40 bg-phone-soft px-3 py-1.5 text-[13px] font-medium text-phone"><PhoneCall size={14} />We would ask for a call here</p>}
            </Rise>
          ))}
        </ol>
        <p className="mt-10 text-[14px] text-ink-3">We can’t say our rule would have stopped it. <Source href={TIMELINE}>City timeline, WLOX</Source> <span className="mx-1">·</span> <Source href={FOX}>The call, FOX10</Source></p>
      </div>
    </section>
  );
}

const short = (cents: number) => `$${(cents / 1e8).toFixed(1)}M`;

/** Three numbers. The middle one is read from the benchmark file, so it can't drift from the results page. */
export function Numbers({ bench }: { bench: BenchView }) {
  const plain = bench.arms[0], ours = bench.arms.find((a) => a.id === "countersign");
  return (
    <section aria-label="The numbers" className="py-10">
      <div className={cn(SHELL, "grid gap-3 md:grid-cols-3 md:gap-4")}>
        <Fact art={<Bars from={24} to={41} className="bg-accent-ink" />} big={<><span className="text-ink-3">24%</span> → <CountUp to={41} suffix="%" /></>} source={<Source href={ZAPIER}>Zapier survey</Source>}>Large US firms with AI agents in finance, 2025 to 2026.</Fact>
        {plain && ours && <Fact art={<Bars from={100} to={(ours.lostCents / plain.lostCents) * 100} className="bg-ok" />} big={<><span className="text-ink-3">{short(plain.lostCents)}</span> → <span className="text-ok">{short(ours.lostCents)}</span></>} source={<span className="text-[13px] text-ink-3">Our own simulation</span>}>Lost to {plain.fraudsTried.toLocaleString("en-US")} frauds, plain agent against Countersign, which still paid {Math.round((ours.honestPaid / ours.honestBills) * 100)}% of honest bills.</Fact>}
        <Fact art={<Shields />} big={<><CountUp to={12} className="text-ok" /> of 12</>} source={<span className="text-[13px] text-ink-3">Run them in the demo</span>}>Attacks on our own agent stopped. One got {dollars(800_000)} out first.</Fact>
      </div>
    </section>
  );
}
const Fact = ({ art, big, source, children }: { art: ReactNode; big: ReactNode; source: ReactNode; children: ReactNode }) => (
  <div className="card flex flex-col rounded-[24px] p-6 md:p-7"><div className="mb-6 flex h-9 flex-col justify-end">{art}</div><p className="text-[32px] leading-10 font-semibold tracking-[-0.03em] whitespace-nowrap tabular-nums lg:text-[38px]">{big}</p><Text className="mt-2 mb-4 text-[15px] leading-6">{children}</Text><p className="mt-auto">{source}</p></div>
);

const LIMITS = [
  "Two people working together can beat it.",
  "A call shows who answers the phone, not whose name is on the account.",
  "If the number in your contract was wrong, so is everything confirmed with it.",
  "It prepares the recall. The bank decides if money comes back.",
  "Nobody has bought it yet. The demo company is invented, its banks are in test mode and its calls are simulated.",
];
const BUILT = [["Swytchcode", "guards every payment"], ["Adaption", "trained our small email reader"], ["LangGraph", "runs each case"]] as const;

export function Closing() {
  return (
    <section className="relative pt-16 pb-10 md:pt-24">
      <div className={SHELL}>
        <div className="card relative overflow-hidden rounded-[28px] px-6 py-16 text-center md:py-24">
          <i aria-hidden className="absolute -top-40 left-[8%] size-[420px] rounded-full bg-mailbox opacity-20 blur-[110px]" />
          <i aria-hidden className="absolute right-[8%] -bottom-48 size-[420px] rounded-full bg-phone opacity-20 blur-[110px]" />
          <Heading className="relative">Now try to get one past it.</Heading>
          <Text className="relative mt-3">No sign-up. No real money.</Text>
          <Actions className="relative mt-8 justify-center" />
        </div>
        <details className="group mt-4 card rounded-[24px]">
          <summary className="flex min-h-16 items-center justify-between px-6 text-[16px] font-medium">What it won’t do<ChevronDown size={18} className="text-ink-3 transition-transform group-open:rotate-180" /></summary>
          <ul className="grid gap-x-10 gap-y-3 px-6 pb-6 text-[15px] leading-6 text-ink-2 md:grid-cols-2">{LIMITS.map((t) => <li key={t}>{t}</li>)}</ul>
        </details>
        <footer className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-2 text-[14px] text-ink-3">{BUILT.map(([name, what]) => <p key={name}><span className="font-medium text-ink-2">{name}</span> {what}</p>)}</footer>
      </div>
    </section>
  );
}
