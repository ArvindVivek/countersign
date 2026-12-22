import { Banknote, FileSearch, PhoneCall, Scale, Stamp, Telescope, Undo2, type LucideIcon } from "lucide-react";
import { cn } from "@/ui/lib/format";
import { Heading, LaneNames, LaneSection, Text } from "./parts";

const LANES = ["A model", "Code", "A person"] as const;
type LaneIndex = 0 | 1 | 2;
const STEPS: { lane: LaneIndex; icon: LucideIcon; title: string; text: string }[] = [
  { lane: 0, icon: FileSearch, title: "Read", text: "The Reader turns an email into claims, each with the exact words it came from. It has no tools." },
  { lane: 1, icon: Stamp, title: "Stamp", text: "Each piece of evidence is marked with everyone who could have faked it alone." },
  { lane: 0, icon: Telescope, title: "Investigate", text: "The Investigator suggests what could explain the request and which check to run next." },
  { lane: 2, icon: PhoneCall, title: "Call", text: "If the destination changes, someone calls the number you already trust and records the answer." },
  { lane: 1, icon: Scale, title: "Prove", text: "The rule counts separate parties. The same evidence always gives the same ruling." },
  { lane: 1, icon: Banknote, title: "Pay through a lock", text: "A proven payment gets a ticket that works once. If any field differs from the ticket, the payment is refused." },
  { lane: 1, icon: Undo2, title: "Watch and undo", text: "The vendor is asked if the money arrived. If not, waiting payments freeze and everything built on the lie is listed." },
];

export function HowItWorks() {
  return (
    <LaneSection id="how" intro={<>
      <Heading>Models read and suggest. Code decides what counts as proof.</Heading>
      <Text className="mt-6">A model can misread an email, and a clever email can mislead a model. So no model output can create proof or release a payment.</Text>
      <dl className="mt-10 grid gap-6 text-[16px] leading-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <Rules title="What a model may do" items={["Turn text into claims with quotes", "Suggest an explanation or a check", "Propose to pay, hold or reject", "Write the case up in plain English"]} />
        <Rules title="What needs code" items={["List who could have faked each item", "Rule on whether it is proven", "Issue and match payment tickets", "Freeze payments and trace a lie"]} />
      </dl>
    </>}>
      <LaneNames names={LANES.map((l) => l)} />
      <ol aria-label="The path of one request">
        {STEPS.map((s, i) => <Step key={s.title} step={s} next={STEPS[i + 1]?.lane} />)}
      </ol>
    </LaneSection>
  );
}

const Rules = ({ title, items }: { title: string; items: string[] }) => (
  <div>
    <dt className="border-b border-line-strong pb-2 font-semibold">{title}</dt>
    {items.map((t) => <dd key={t} className="border-b border-line py-2 text-ink-2">{t}</dd>)}
  </div>
);

const COLUMN = ["md:col-start-1", "md:col-start-2", "md:col-start-3"];
const curve = (from: number, to: number, height: number) => `M${from} 0C${from} ${height / 2} ${to} ${height / 2} ${to} ${height}`;

/** Wide: a card in its lane with a curve to the next. Phone: a small three lane track beside the text. */
function Step({ step: { lane, icon: Icon, title, text }, next }: { step: (typeof STEPS)[number]; next?: LaneIndex }) {
  const x = (l: number) => 12 + l * 24;
  return (
    <li className="relative max-md:pb-8 max-md:pl-[92px] max-md:last:pb-0">
      <div aria-hidden className="absolute inset-y-0 left-0 w-[72px] md:hidden">
        {[0, 1, 2].map((l) => <i key={l} style={{ left: x(l) }} className="absolute inset-y-0 w-px bg-line-strong" />)}
        {next !== undefined && (
          <svg viewBox="0 0 72 100" preserveAspectRatio="none" className="absolute top-4 left-0 h-full w-full text-accent-ink">
            <path d={curve(x(lane), x(next), 100)} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        <span style={{ left: x(lane) - 14 }} className="absolute top-0 z-10 grid size-7 place-items-center rounded-full border-2 border-accent-ink bg-surface text-accent-ink"><Icon size={14} /></span>
      </div>
      <div className="md:grid md:grid-cols-3">
        <div className={cn("md:px-3 xl:px-5", COLUMN[lane])}>
          <div className={cn("md:rounded-md md:border-2 md:bg-surface md:p-4", lane === 0 ? "md:border-dashed md:border-ink-3" : "md:border-accent-ink")}>
            <h3 className="flex items-center gap-2 text-[17px] leading-6 font-semibold"><Icon size={18} className="text-accent-ink max-md:hidden" />{title}</h3>
            <p className="text-[14px] leading-5 text-ink-2 md:sr-only">Done by {LANES[lane].toLowerCase()}</p>
            <p className="mt-1 text-[15px] leading-[22px] text-ink">{text}</p>
          </div>
        </div>
      </div>
      {next !== undefined && (
        <svg aria-hidden viewBox="0 0 300 44" preserveAspectRatio="none" className="block h-11 w-full text-accent-ink max-md:hidden">
          <path d={curve(50 + lane * 100, 50 + next * 100, 44)} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </li>
  );
}
