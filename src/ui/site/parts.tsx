import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/ui/kit/button";
import { cn } from "@/ui/lib/format";
import { ThemeButton } from "./theme-button";

export const CODE_URL = "https://github.com/ArvindVivek/countersign";
export const SHELL = "mx-auto w-full max-w-[1400px] px-5 md:px-10";

export const Heading = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h2 className={cn("text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] md:text-[38px]", className)}>{children}</h2>
);
export const Text = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("max-w-[60ch] text-[16px] leading-[26px] text-pretty text-ink-2", className)}>{children}</p>
);
export const Source = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-[14px] leading-5 text-accent-ink underline decoration-accent-ink/40 underline-offset-[3px] hover:decoration-accent-ink">{children}</a>
);

/** Text on the left and three lanes on the right. Hero, Mobile and How share it, so the lane lines run unbroken. */
export function LaneSection({ id, intro, children }: { id: string; intro: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 border-t border-line-strong">
      <div className={cn(SHELL, "grid lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]")}>
        <div className="py-14 lg:border-r lg:border-line-strong lg:py-24 lg:pr-12"><div className="lg:sticky lg:top-28">{intro}</div></div>
        <div className="relative pb-16 md:max-lg:border-x md:max-lg:border-line-strong lg:border-r lg:border-line-strong lg:py-24">
          <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-3 max-md:hidden"><i /><i className="border-l border-line-strong" /><i className="border-l border-line-strong" /></div>
          <div className="relative">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function LaneNames({ names }: { names: ReactNode[] }) {
  return <div aria-hidden className="mb-8 grid grid-cols-3 text-[16px] leading-[22px] font-semibold max-md:hidden md:max-lg:pt-8">{names.map((n, i) => <p key={i} className="px-5">{n}</p>)}</div>;
}

const big = "h-12 px-5 text-[16px]";
export function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {/* No prefetch: opening /start creates a practice company. */}
      <Link href="/start" prefetch={false} className={buttonClass("primary", "md", big)}>Open the demo company</Link>
      <a href={CODE_URL} className={buttonClass("plain", "md", big)}>Read the code</a>
    </div>
  );
}

const Mark = () => (
  <svg viewBox="0 0 32 32" aria-hidden className="size-7"><rect width="32" height="32" rx="7" fill="#234c94" /><path d="M6.5 17l4.5 5L20 10.5M15.5 20.5l1.5 1.5 9-11.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const NAV = [["#mobile", "The Mobile case"], ["#how", "How it works"], ["#contractors", "For contractors"], ["#limits", "Limits"]] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line-strong bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-30 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-[15px]">Skip to the page</a>
      <div className={cn(SHELL, "flex h-16 items-center gap-2 md:gap-8")}>
        <a href="#main" className="flex min-h-11 items-center gap-2 text-[18px] font-semibold tracking-[-0.01em]"><Mark />Countersign</a>
        <nav aria-label="On this page" className="flex gap-6 text-[15px] text-ink-2 max-md:hidden">
          {NAV.map(([href, label]) => <a key={href} href={href} className="flex min-h-11 items-center hover:text-ink">{label}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <ThemeButton />
          <Link href="/start" prefetch={false} className={buttonClass("plain", "md", "h-10 px-3 text-[15px] md:px-4 max-[359px]:hidden md:max-lg:hidden")}>Open the demo</Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line-strong bg-surface">
      <div className={cn(SHELL, "grid grid-cols-1 gap-10 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:py-24")}>
        <Heading>Open the practice company and try to get a payment past it.</Heading>
        <div className="lg:pl-5">
          <Actions />
          <Text className="mt-6 text-[15px] leading-6">The hosted company, its vendors and its people are invented. Its banks run in test mode and its phone calls are simulated, so no real money can move.</Text>
        </div>
      </div>
    </footer>
  );
}
