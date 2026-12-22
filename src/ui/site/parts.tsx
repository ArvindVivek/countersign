import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/ui/kit/bits";
import { buttonClass } from "@/ui/kit/button";
import { cn } from "@/ui/lib/format";

export const CODE_URL = "https://github.com/ArvindVivek/countersign";
export const SHELL = "mx-auto w-full max-w-[1200px] px-5 md:px-8";

export const Heading = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h2 className={cn("text-[32px] leading-[1.08] font-semibold tracking-[-0.032em] md:text-[46px]", className)}>{children}</h2>
);
export const Text = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("text-[16px] leading-[26px] text-pretty text-ink-2", className)}>{children}</p>
);
export const Source = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center text-[13px] text-ink-3 underline decoration-line-strong underline-offset-4 hover:text-ink max-md:min-h-10">{children}</a>
);

const big = "h-12 rounded-full px-6 text-[15px]";
export function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {/* No prefetch: opening /start creates a practice company. */}
      <Link href="/start" prefetch={false} className={buttonClass("primary", "md", big)}>Open the demo<ArrowRight size={16} /></Link>
      <a href={CODE_URL} className={buttonClass("plain", "md", cn(big, "glass"))}>Read the code</a>
    </div>
  );
}

const NAV = [["#try", "Try it"], ["#how", "How it works"], ["#mobile", "Why"]] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-3 z-20 px-3">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-6 focus:z-30 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">Skip to the page</a>
      <div className="glass mx-auto flex h-14 max-w-[760px] items-center rounded-full border border-line pr-2 pl-5">
        <a href="#main" className="flex min-h-11 items-center gap-2 text-[16px] font-semibold tracking-tight"><Wordmark />Countersign</a>
        <nav aria-label="On this page" className="mx-auto flex gap-7 text-[14px] text-ink-2 max-md:hidden">
          {NAV.map(([href, label]) => <a key={href} href={href} className="flex min-h-11 items-center hover:text-ink">{label}</a>)}
        </nav>
        <Link href="/start" prefetch={false} className={buttonClass("primary", "md", "h-10 rounded-full px-4 max-md:ml-auto")}>Open the demo</Link>
      </div>
    </header>
  );
}
