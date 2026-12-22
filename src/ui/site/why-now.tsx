import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Heading, SHELL, Source, Text } from "./parts";

export function WhyNow() {
  return (
    <section id="why" className="scroll-mt-16 border-t border-line-strong bg-surface">
      <div className={cn(SHELL, "py-14 lg:py-24")}>
        <Heading className="max-w-[24ch]">Software is starting to pay the bills, and people expect to check less of it.</Heading>
        <div className="mt-12 grid gap-x-20 gap-y-14 lg:grid-cols-2">
          <Change title="Large US firms with AI agents in finance" rows={[["2025", 24], ["2026", 41]]}
            source={<Source href="https://zapier.com/blog/ai-agents-survey/">Zapier, a vendor survey</Source>}>
            About 510 leaders a year at firms with 1,000 or more staff. Your firm is probably smaller, so read this as where larger ones are heading. It does not mean those agents move money.
          </Change>
          <Change title="A person approves everything the AI does" rows={[["Today", 54], ["Expected in two years", 21]]} expected
            source={<Source href="https://tipalti.com/wp-content/uploads/2026/12/State_of_AI_Usage_Finance_8Dec26_FINAL.pdf">Tipalti, a vendor survey</Source>}>
            500 finance professionals who use or test AI, asked about their busiest finance and payables tasks. The two answers cover slightly different groups, so read them as a direction.
          </Change>
          <Finding title="The bank’s terms put the agent’s payments on you." source={<Source href="https://www.wellsfargo.com/online-banking/online-access-agreement/upcoming/">Wells Fargo online access agreement</Source>}>
            Since November 24, 2026, Wells Fargo’s terms have treated a payment made by your agent as one you authorized yourself, unless the law says otherwise. Those terms include business online banking.
          </Finding>
          <Finding title="All ten models in a December 2026 test lost money when attacked." source={<Source href="https://arxiv.org/abs/2612.12320">EconSecBench, arXiv 2612.12320</Source>}>
            The two strongest lost money in 5.6% of attempts and the weakest in 74.3%. It was a simulation with no approval step, and it did not test bank account changes specifically.
          </Finding>
        </div>
        <Text className="mt-14 border-t border-line-strong pt-6 text-ink">We have found no confirmed case of a named company losing money because an AI agent paid a fake vendor. In the losses described on this page, people sent the money.</Text>
      </div>
    </section>
  );
}

function Change({ title, rows, expected, source, children }: { title: string; rows: [string, number][]; expected?: boolean; source: ReactNode; children: ReactNode }) {
  return (
    <figure>
      <figcaption className="text-[20px] leading-7 font-semibold tracking-[-0.01em]">{title}</figcaption>
      <dl className="mt-5 grid gap-4">
        {rows.map(([label, value], i) => (
          <div key={label} className="grid grid-cols-[1fr_auto] items-end gap-x-4 gap-y-1.5">
            <dt className="text-[15px] leading-6 text-ink-2">{label}</dt>
            <dd className="text-[26px] leading-8 font-semibold tracking-[-0.02em] tabular-nums">{value}%</dd>
            <div aria-hidden className="col-span-2 h-3 bg-hover">
              <div style={{ width: `${value}%` }} className={cn("h-full rounded-r-[4px]", expected && i === 1 ? "border-2 border-dashed border-accent-ink" : "bg-accent-ink")} />
            </div>
          </div>
        ))}
      </dl>
      <Text className="mt-5 text-[15px] leading-6">{children}</Text>
      <p className="mt-2">{source}</p>
    </figure>
  );
}

const Finding = ({ title, source, children }: { title: string; source: ReactNode; children: ReactNode }) => (
  <div>
    <h3 className="max-w-[34ch] text-[20px] leading-7 font-semibold tracking-[-0.01em]">{title}</h3>
    <Text className="mt-3 text-[15px] leading-6">{children}</Text>
    <p className="mt-2">{source}</p>
  </div>
);
