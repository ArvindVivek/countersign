import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Ruling } from "@/core/types";
import type { PersonView } from "@/server/contracts";
import { cn, initials } from "@/ui/lib/format";
import { RULING, TONE_TEXT, type Tone } from "@/ui/lib/meta";

export const Kbd = ({ keys }: { keys: string[] }) => (
  <span className="inline-flex shrink-0 items-center gap-0.5" aria-hidden>
    {keys.map((k, i) => <kbd key={i} className="grid h-[18px] min-w-[18px] place-items-center rounded-sm border border-line-strong bg-raised px-1 font-sans text-[11px] leading-none text-ink-2">{k}</kbd>)}
  </span>
);

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-md bg-selected", className)} />;

/** An icon and a word together, never color alone. */
export const Mark = ({ icon: Icon, tone, children, className }: { icon: LucideIcon; tone: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex min-w-0 items-center gap-1.5", TONE_TEXT[tone], className)}><Icon size={14} /><span className="truncate">{children}</span></span>
);
export const RulingMark = ({ ruling, className }: { ruling: Ruling; className?: string }) => {
  const r = RULING[ruling];
  return <Mark icon={r.icon} tone={r.tone} className={className}>{r.label}</Mark>;
};

/** Keeps a phone number on one line inside running text. */
export const Unbroken = ({ children }: { children: string }) => <>{children.split(/(\(\d{3}\) \d{3}-\d{4})/).map((s, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{s}</span> : s))}</>;

export const Avatar = ({ person, size = 20 }: { person: Pick<PersonView, "name" | "hue">; size?: number }) => (
  <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-medium text-white select-none"
    style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), background: `oklch(0.47 0.07 ${person.hue})` }}>{initials(person.name)}</span>
);

export const Empty = ({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
    <Icon size={22} className="text-ink-3" />
    <h2 className="font-medium">{title}</h2>
    {children && <div className="max-w-sm text-ink-2">{children}</div>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const Section = ({ title, note, aside, children, className, id }: { title: string; note?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) => (
  <section id={id} className={cn("border-t border-line py-5", className)}>
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div className="min-w-0"><h2 className="text-base font-semibold">{title}</h2>{note && <p className="text-ink-2">{note}</p>}</div>
      {aside}
    </div>
    {children}
  </section>
);

export const Wordmark = () => (
  <svg viewBox="0 0 32 32" width={20} height={20} aria-hidden className="shrink-0"><rect width="32" height="32" rx="7" className="fill-accent" /><path d="M6.5 17l4.5 5L20 10.5M15.5 20.5l1.5 1.5 9-11.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
