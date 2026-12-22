import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Ruling } from "@/core/types";
import type { PersonView } from "@/server/contracts";
import { cn, initials } from "@/ui/lib/format";
import { RULING, TONE_SOFT, TONE_TEXT, type Tone } from "@/ui/lib/meta";

export const Kbd = ({ keys }: { keys: string[] }) => (
  <span className="inline-flex shrink-0 items-center gap-0.5" aria-hidden>
    {keys.map((k, i) => <kbd key={i} className="grid h-[18px] min-w-[18px] place-items-center rounded-sm border border-line bg-raised px-1 font-sans text-[11px] leading-none text-ink-2">{k}</kbd>)}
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
    style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), background: `linear-gradient(145deg, oklch(0.58 0.1 ${person.hue}), oklch(0.42 0.08 ${person.hue}))` }}>{initials(person.name)}</span>
);

export const Empty = ({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-20 text-center">
    <span className="card mb-2 grid size-12 place-items-center text-ink-2"><Icon size={20} /></span>
    <h2 className="text-lg font-semibold">{title}</h2>
    {children && <div className="max-w-sm text-ink-2">{children}</div>}
    {action && <div className="mt-3">{action}</div>}
  </div>
);

/** A titled card. */
export const Section = ({ title, note, aside, children, className, id }: { title: string; note?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) => (
  <section id={id} className={cn("card p-5", className)}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="min-w-0"><h2 className="text-base font-semibold">{title}</h2>{note && <p className="text-ink-3">{note}</p>}</div>
      {aside}
    </div>
    {children}
  </section>
);

/** A small rounded tile that holds an icon. */
export const Tile = ({ icon: Icon, className, size = 32 }: { icon: LucideIcon; className?: string; size?: number }) => (
  <span aria-hidden style={{ width: size, height: size }} className={cn("grid shrink-0 place-items-center rounded-lg border border-line bg-raised text-ink-2", className)}><Icon size={size / 2} /></span>
);

/** One number worth reading, with room for a small picture beside it. */
export const Stat = ({ label, value, tone, children, className }: { label: string; value: ReactNode; tone?: Tone; children?: ReactNode; className?: string }) => (
  <div className={cn("card flex min-w-0 items-end justify-between gap-4 px-5 py-4", className)}>
    <div className="min-w-0"><p className="truncate text-ink-3">{label}</p><p className={cn("mt-1 truncate text-2xl max-sm:text-xl font-semibold tracking-tight tabular-nums", tone && TONE_TEXT[tone])}>{value}</p></div>
    {children}
  </div>
);

/** A ruling as the seal and a word. */
export const Pill = ({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONE_SOFT[tone], TONE_TEXT[tone], className)}>{children}</span>
);

/** Two or three choices that swap what is shown. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: ReactNode; name?: string; className?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-line bg-raised p-0.5 max-md:p-0">
      {options.map((o) => (
        <button key={o.id} type="button" title={o.name} aria-label={o.name} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn("grid h-7 min-w-8 place-items-center rounded-md px-2 text-ink-3 transition-colors hover:text-ink max-md:h-10 max-md:min-w-10", value === o.id && "bg-selected text-ink shadow-[inset_0_1px_0_var(--c-sheen)]", o.className)}>{o.label}</button>
      ))}
    </div>
  );
}

export { Wordmark } from "./seal";
