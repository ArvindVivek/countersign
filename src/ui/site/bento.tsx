import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Chain, Dial, Falls, Funnel, Rise, TicketArt, Wall } from "./art";
import { Heading, SHELL } from "./parts";

/** How it works, one picture per idea. */
export function Bento() {
  return (
    <section id="how" className="scroll-mt-20 py-16 md:py-24">
      <div className={SHELL}>
        <Heading className="mx-auto max-w-[18ch] text-center">Count who could be lying, not how much paper they sent.</Heading>
        <ul className="mt-12 grid grid-cols-1 gap-3 md:grid-cols-6 md:gap-4">
          <Cell className="md:col-span-4" title="Five documents, one witness." text="Everything from one mailbox counts once."><Funnel /></Cell>
          <Cell className="md:col-span-2" title="Only call numbers you already trust." text="Never the one in the email."><Dial /></Cell>
          <Cell className="md:col-span-2" title="A ticket for every payment." text="Exact amount, exact account, used once."><TicketArt /></Cell>
          <Cell className="md:col-span-4" title="The AI never touches the bank." text="It can ask. Plain code decides."><Wall /></Cell>
          <Cell className="md:col-span-3" title="One lie found, all of it undone." text="Everything built on it falls too."><Falls /></Cell>
          <Cell className="md:col-span-3" title="A record nobody can quietly edit." text="Each entry locks the one before."><Chain /></Cell>
        </ul>
      </div>
    </section>
  );
}

const Cell = ({ className, title, text, children }: { className: string; title: string; text: string; children: ReactNode }) => (
  <Rise as="li" className={cn("card flex min-w-0 flex-col overflow-hidden rounded-[24px]", className)}>
    <div aria-hidden className="dots relative grid h-[220px] place-items-center overflow-hidden border-b border-line px-6">{children}</div>
    <div className="p-6"><h3 className="text-[19px] leading-6 font-semibold tracking-tight">{title}</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">{text}</p></div>
  </Rise>
);
