import { PhoneCall } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Heading, LaneNames, LaneSection, Source, Text } from "./parts";

const TIMELINE = "https://www.wlox.com/2026/11/11/anatomy-fraud-mobile-releases-detailed-timeline-showing-how-fraudsters-got-147-million/";
const FOX = "https://www.fox10tv.com/2026/11/06/employees-mobile-fraud-case-should-have-spotted-subtle-differences-email-addresses-mayor-says/";
const ENR = "https://www.enr.com/articles/64095-fraudster-spent-months-posing-as-contractor-before-diverting-147m-payment";

const LEFT = "md:col-span-2 md:col-start-1";
const RIGHT = "md:col-start-3 max-md:ml-10";

export function MobileCase() {
  return (
    <LaneSection id="mobile" intro={<>
      <Heading>In October 2026, Mobile, Alabama paid $14.7 million to the wrong account.</Heading>
      <Text className="mt-6">The contractor was real, and so was the arena it was building. The person writing to the city’s finance staff was an impostor who had been asking them to change the vendor record since May.</Text>
      <Text className="mt-4">Read down the third lane. In the city’s published timeline, the real contractor is not heard from until October 7, five days after staff sent the payment instructions.</Text>
      <Text className="mt-4 text-ink">We cannot say our rule would have prevented this. Someone still has to make the call and record the answer honestly. The rule would have asked for that call in May, and it would not have counted a call to a number that came from the email.</Text>
    </>}>
      <LaneNames names={["The impostor", "City finance staff", "The real contractor"]} />
      <ol className="grid grid-cols-1 gap-10 md:gap-12">
        <Step date="May 22 to 27">
          <Event className={LEFT} who="The impostor and city staff" source={<Source href={TIMELINE}>City timeline, reported by WLOX</Source>}>Someone posing as the contractor asks for a routine update to its vendor record. The city changes the bank details in its files.</Event>
          <Ask className={RIGHT}>Countersign asks for a recorded call here, to the number the city already had.</Ask>
        </Step>
        <Step date="June 22 and July 13">
          <Event className={LEFT} who="The impostor and city staff" source={<><Source href={TIMELINE}>City timeline, reported by WLOX</Source><Source href={FOX}>The supervisor’s call, FOX10</Source></>}>The record changes two more times. On a date the reports do not give, a supervisor does call to check, using the number in the email and not the approved number.</Event>
        </Step>
        <Step date="October 2">
          <Event className={LEFT} who="City staff" source={<><Source href={TIMELINE}>City timeline, reported by WLOX</Source><Source href={FOX}>Bank date, FOX10</Source></>}>The city sends instructions to pay <strong className="font-semibold">$14.7 million</strong>. The bank processes the payment on October 5.</Event>
        </Step>
        <Step date="October 7">
          <Ask className={LEFT}>Countersign asks the vendor whether a payment to a new account arrived. A no freezes whatever is still waiting and starts the recall.</Ask>
          <Event className={RIGHT} who="The real contractor" source={<><Source href={TIMELINE}>City timeline, WLOX</Source><Source href={ENR}>Leaders told, ENR</Source></>}>The contractor says it has not been paid. City leaders learn of the loss on October 16.</Event>
        </Step>
      </ol>
    </LaneSection>
  );
}

const Step = ({ date, children }: { date: string; children: ReactNode }) => (
  <li>
    <h3 className="mb-3 text-[20px] leading-7 font-semibold tracking-[-0.01em] md:px-5"><span className="bg-canvas md:pr-2">{date}</span></h3>
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-0">{children}</div>
  </li>
);

const Event = ({ className, who, source, children }: { className: string; who: string; source: ReactNode; children: ReactNode }) => (
  <div className={cn("md:px-5", className)}>
    <div className="h-full rounded-md border border-line-strong bg-surface p-4">
      <p className="mb-1 text-[14px] leading-5 font-semibold md:sr-only">{who}</p>
      <p className="text-[16px] leading-6">{children}</p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">{source}</p>
    </div>
  </div>
);

const Ask = ({ className, children }: { className: string; children: ReactNode }) => (
  <div className={cn("md:px-5", className)}>
    <p className="flex gap-2.5 rounded-md border-2 border-dashed border-accent-ink bg-accent-soft p-4 text-[15px] leading-[22px] font-medium text-accent-ink"><PhoneCall size={18} className="mt-0.5" /><span>{children}</span></p>
  </div>
);
