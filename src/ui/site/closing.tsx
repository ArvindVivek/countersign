import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Heading, SHELL, Source, Text } from "./parts";

const SPLIT = "grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]";

export function ForContractors() {
  return (
    <section id="contractors" className="scroll-mt-16 border-t border-line-strong">
      <div className={cn(SHELL, SPLIT, "py-14 lg:py-24")}>
        <div>
          <Heading>Before Friday’s payment run, know which bank changes are real.</Heading>
          <Text className="mt-6">Countersign is built for commercial and civil contractors with 20 to 499 staff who pay subcontractors electronically. The controller uses it, along with whoever runs payables.</Text>
          <Text className="mt-4">One builder paid $93,425 to a fake account after finance skipped the required call, and then had to pay the real steel firm too. Its insurance later covered the loss.</Text>
          <p className="mt-2"><Source href="https://webcdn.cfc.com/media/2694/cyber-case-study_subcontracter-scam-construction-firm_a5_dollar_digital.pdf">Case study from CFC, a cyber insurer</Source></p>
        </div>
        <div>
          <dl className="border-t border-line-strong">
            <Row name="Subcontract">The phone number in the signed subcontract is where trust begins. A later number counts only after someone confirms it through the earlier one.</Row>
            <Row name="Pay application">The amount is matched to the order from your buyer and the receipt from your site manager. The payment goes to the account on file, with no call needed.</Row>
            <Row name="New bank details">They open a separate case, and the pay application waits until a recorded call settles it.</Row>
            <Row name="Lien waiver">A signed waiver covers the claim for payment. It does not show whose bank account you are about to pay. Countersign does not track waivers today.</Row>
          </dl>
          <div className="mt-10 rounded-md bg-accent-soft p-5 md:p-6">
            <h3 className="text-[20px] leading-7 font-semibold">What it costs</h3>
            <Text className="mt-2 text-ink">The core is free and open, and you can run it yourself. A hosted plan is planned. We have not tested a price with customers, so we are not listing one.</Text>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Limits() {
  return (
    <section id="limits" className="scroll-mt-16 border-t border-line-strong bg-surface">
      <div className={cn(SHELL, SPLIT, "py-14 lg:py-24")}>
        <div>
          <Heading>What it will not do</Heading>
          <Text className="mt-6">You should know where this stops before you rely on it.</Text>
        </div>
        <ul className="grid grid-cols-1 gap-x-12 gap-y-9 md:grid-cols-2">
          <Limit title="Stop two parties working together">A thief who holds both the mailbox and the phone can beat the rule, and so can two dishonest employees. <a href="#try" className="text-accent-ink underline underline-offset-[3px]">You can try it at the top of this page.</a></Limit>
          <Limit title="Prove who owns an account">A phone call shows who answers a trusted number. It does not show whose name is on the bank account.</Limit>
          <Limit title="Repair a bad starting point">If the number in your subcontract file was wrong from the start, everything confirmed through it is wrong too.</Limit>
          <Limit title="Bring the money back">It freezes what is waiting and prepares the recall for your bank. The bank decides whether the money returns.</Limit>
          <Limit title="Show you a customer list">Nobody has bought it yet, and no contractor has told us they would pay for it.</Limit>
          <Limit title="Run on real records today">The company in the demo is invented, the emails are synthetic, the banks are in test mode and the calls are simulated.</Limit>
        </ul>
      </div>
    </section>
  );
}

export function BuiltWith() {
  return (
    <section id="built" className="scroll-mt-16 border-t border-line-strong">
      <div className={cn(SHELL, SPLIT, "py-14 lg:py-24")}>
        <Heading>What it is built with</Heading>
        <dl className="border-t border-line-strong">
          <Row name="Swytchcode">Every payment and every email leaves through it, and its policies refuse a payment that has no ticket.</Row>
          <Row name="Adaption">It trains and serves the Reader, the small model that turns emails into claims.</Row>
          <Row name="LangGraph">It carries each case from one step to the next and waits when a person has to act.</Row>
          <Row name="Next.js">It serves this page and the screens your team would work in.</Row>
          <Row name="Postgres">It stores the cases, the contacts and the journal of every decision.</Row>
        </dl>
      </div>
    </section>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-x-6 gap-y-1 border-b border-line-strong py-5 md:grid-cols-[180px_1fr]">
    <dt className="text-[17px] leading-[26px] font-semibold">{name}</dt>
    <dd className="max-w-[60ch] text-[16px] leading-[26px] text-ink-2">{children}</dd>
  </div>
);

const Limit = ({ title, children }: { title: string; children: ReactNode }) => (
  <li>
    <h3 className="text-[17px] leading-6 font-semibold">{title}</h3>
    <Text className="mt-1.5 text-[15px] leading-6">{children}</Text>
  </li>
);
