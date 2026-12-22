import { Bot, Check, FileText, Landmark, Lock, Mail, Phone, PhoneOff, Ticket, X } from "lucide-react";
import type { ReactNode } from "react";
import { SealMark } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";
import { Heading, SHELL } from "./parts";

/** How it works, one picture per idea. */
export function Bento() {
  return (
    <section id="how" className="scroll-mt-20 py-16 md:py-24">
      <div className={SHELL}>
        <Heading className="mx-auto max-w-[18ch] text-center">Count who could be lying, not how much paper they sent.</Heading>
        <ul className="mt-12 grid grid-cols-1 gap-3 md:grid-cols-6 md:gap-4">
          <Cell className="md:col-span-4" title="Five documents, one witness." text="Everything from one mailbox counts once."><Funnel /></Cell>
          <Cell className="md:col-span-2" title="Only call numbers you already trust." text="Never the one in the email."><Numbers /></Cell>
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
  <li className={cn("card flex min-w-0 flex-col overflow-hidden rounded-[24px]", className)}>
    <div aria-hidden className="dots relative grid h-[220px] place-items-center overflow-hidden border-b border-line px-6">{children}</div>
    <div className="p-6"><h3 className="text-[19px] leading-6 font-semibold tracking-tight">{title}</h3><p className="mt-1 text-[15px] leading-6 text-ink-2">{text}</p></div>
  </li>
);
const chip = "glass flex items-center gap-2 rounded-xl border border-line-strong px-3 py-2 text-[13px]";

const DOCS = [["Email", Mail], ["Bank letter", FileText], ["Invoice", FileText], ["Reply", Mail], ["Signature", Mail]] as const;
const Funnel = () => (
  <div className="relative h-[190px] w-full max-w-[600px]">
    <svg viewBox="0 0 600 190" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
      {DOCS.map((_, i) => <path key={i} d={`M100 ${15 + i * 40}C300 ${15 + i * 40} 320 95 540 95`} stroke="var(--c-mailbox)" strokeOpacity=".5" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />)}
    </svg>
    {DOCS.map(([name, Icon], i) => <span key={name} className={cn("absolute left-0 flex items-center gap-2 rounded-xl border border-line-strong bg-raised px-3 text-[13px] whitespace-nowrap h-[30px] w-[130px] max-sm:w-[112px]")} style={{ top: i * 40 }}><Icon size={14} className="text-mailbox" />{name}</span>)}
    <span className="absolute top-1/2 right-0 grid size-[104px] -translate-y-1/2 place-items-center rounded-full border border-mailbox/50 bg-mailbox-soft shadow-[0_0_60px_-8px_var(--c-mailbox)] max-sm:size-[84px]"><b className="text-[40px] leading-none font-semibold text-mailbox">1</b></span>
  </div>
);
const Numbers = () => (
  <div className="grid w-full max-w-[250px] gap-3">
    <span className={cn(chip, "-rotate-2 text-ink-3 line-through")}><PhoneOff size={15} className="text-bad" />(555) 555-0199<X size={15} className="ml-auto text-bad" /></span>
    <span className={cn(chip, "rotate-1 border-phone/50 bg-phone-soft py-3 text-[15px] font-medium shadow-[0_0_50px_-12px_var(--c-phone)]")}><Phone size={16} className="text-phone" />(555) 555-0100<Check size={16} className="ml-auto text-phone" /></span>
  </div>
);
const TicketArt = () => (
  <div className="relative w-[230px] shrink-0 -rotate-6 md:max-lg:scale-[0.78] rounded-2xl border border-accent-ink/40 bg-linear-to-br from-accent-soft to-surface p-4 shadow-[0_24px_50px_-20px_#000]">
    <span className="flex items-center justify-between text-accent-ink"><Ticket size={18} /><SealMark ruling="proven" size={20} /></span>
    <p className="mt-3 text-[26px] leading-8 font-semibold tracking-tight">$48,200.00</p>
    <p className="mt-2 flex justify-between border-t border-dashed border-line-strong pt-2.5 text-ink-2"><span>Account 0142</span><span>1 use</span></p>
    <i className="absolute -left-2 bottom-8 size-4 rounded-full bg-surface" /><i className="absolute -right-2 bottom-8 size-4 rounded-full bg-surface" />
  </div>
);
const Wall = () => (
  <div className="flex w-full max-w-[560px] items-center">
    <span className="grid size-16 shrink-0 place-items-center rounded-2xl border border-line-strong bg-raised"><Bot size={26} className="text-accent-ink" /></span>
    <i className="h-px flex-1 bg-linear-to-r from-accent-ink/20 to-accent-ink" />
    <span className="glass grid h-[164px] w-14 shrink-0 place-items-center rounded-2xl border border-line-strong shadow-[0_0_60px_-14px_var(--c-accent-ink)]"><Lock size={20} /></span>
    <i className="h-px flex-1 border-t border-dashed border-line-strong" />
    <span className="grid size-16 shrink-0 place-items-center rounded-2xl border border-line-strong bg-raised"><Landmark size={26} className="text-ok" /></span>
  </div>
);
const Falls = () => (
  <div className="relative h-[170px] w-full max-w-[400px]">
    <svg viewBox="0 0 400 170" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none" stroke="var(--c-risk)" strokeOpacity=".6" strokeDasharray="4 4"><path d="M200 45V80M200 80C200 105 65 90 65 125M200 80V125M200 80C200 105 335 90 335 125" vectorEffect="non-scaling-stroke" /></svg>
    <span className={cn(chip, "absolute top-1 left-1/2 -translate-x-1/2 border-risk/60 bg-risk-soft font-medium text-risk")}><X size={14} />Fake contact</span>
    {["Phone", "Account", "Payment"].map((t, i) => <span key={t} className={cn(chip, "absolute bottom-1 w-[96px] -translate-x-1/2 justify-center text-ink-3 line-through")} style={{ left: `${[16.2, 50, 83.8][i]}%` }}>{t}</span>)}
  </div>
);
const Chain = () => (
  <div className="flex items-center">
    {[0, 1, 2, 3, 4].map((i) => <span key={i} className="flex items-center">{i > 0 && <i className="h-0.5 w-5 bg-ok/60 sm:w-7" />}<span className={cn("grid size-11 place-items-center rounded-xl border border-ok/40 bg-ok-soft text-ok sm:size-14", i === 4 && "shadow-[0_0_44px_-8px_var(--c-ok)]")}><Lock size={17} /></span></span>)}
  </div>
);
