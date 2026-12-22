import { ArrowUp, Mail, Phone, Unlink } from "lucide-react";
import { traceChain } from "@/core/chain";
import type { Contact } from "@/core/types";
import { cn, dayYear, phone } from "@/ui/lib/format";

/** Contacts in the order we learned them. A solid line means the new one was confirmed through one we already trusted. */
export function ContactChain({ contacts, callId }: { contacts: Contact[]; callId?: string | null }) {
  // Contacts learned on the same day read root first.
  const depth = (c: Contact) => traceChain(c.id, contacts).links.length;
  const list = [...contacts].sort((a, b) => Date.parse(a.validFrom) - Date.parse(b.validFrom) || depth(a) - depth(b) || Number(b.channel === "phone") - Number(a.channel === "phone"));
  if (!list.length) return <p className="text-ink-2">We have no contact on file for them yet.</p>;
  const links = new Map(list.map((c) => [c.id, traceChain(c.id, list)]));
  const callTo = callId ?? list.map((c) => links.get(c.id)?.useInstead).find(Boolean) ?? null;
  const anyBroken = list.some((c) => !links.get(c.id)!.unbroken);
  const trusted = list.find((c) => c.id === callTo);
  const firstBad = list.find((c) => !links.get(c.id)!.unbroken && c.state !== "revoked") ?? list.find((c) => !links.get(c.id)!.unbroken);

  return (
    <div className="@container">
      {firstBad && <p className="mb-3 flex items-start gap-1.5 text-warn"><Unlink size={14} className="mt-[3px]" /><span>Never confirmed through {trusted ? phone(trusted.value) : "a contact we already trusted"}. Broken since {dayYear(firstBad.validFrom)}.</span></p>}
      <ol className="quiet-scroll flex overflow-x-auto pb-1 @max-[699px]:flex-col">
        {list.map((c, i) => {
          const ok = links.get(c.id)!.unbroken;
          const own = links.get(c.id)!.links[0];
          const Icon = c.channel === "phone" ? Phone : Mail;
          const pointed = anyBroken && c.id === callTo;
          return (
            <li key={c.id} className="flex min-w-0 flex-1 @max-[699px]:flex-none @min-[700px]:min-w-[172px] @min-[700px]:flex-col">
              <div className="flex items-center @max-[699px]:w-8 @max-[699px]:flex-col">
                {i > 0 && <Segment ok={ok} />}
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border bg-surface", ok ? "border-ok text-ok" : "border-dashed border-warn text-warn")}><Icon size={14} /></span>
                {i < list.length - 1 && <span className={cn("flex-1 @max-[699px]:w-0 @max-[699px]:border-l @min-[700px]:h-0 @min-[700px]:border-t", links.get(list[i + 1].id)!.unbroken ? "border-ok" : "border-dashed border-line-strong")} />}
              </div>
              <div className={cn("min-w-0 pt-1.5 pr-4 pb-3 @max-[699px]:pl-2 @min-[700px]:pb-0", i === 0 ? "@max-[699px]:pt-1" : ok ? "@max-[699px]:pt-4" : "@max-[699px]:pt-10")}>
                <p className={cn("break-words", c.channel === "phone" && "num")}>{phone(c.value)}</p>
                <p className="text-ink-2">{c.label}</p>
                <p className="text-xs text-ink-3">{dayYear(c.validFrom)}{c.validTo && ` to ${dayYear(c.validTo)}`}</p>
                <p className={cn("text-xs", ok ? "text-ok" : c.state === "revoked" ? "text-bad" : "text-warn")}>{ok ? (c.confirmedThroughId ? own.why : "Trusted from the start") : c.state === "revoked" ? "We no longer trust this" : "Never confirmed"}</p>
                {pointed && <p className="mt-1.5 flex items-center gap-1.5 font-medium text-accent-ink"><ArrowUp size={14} />Call this number instead</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const Segment = ({ ok }: { ok: boolean }) =>
  ok ? <span className="border-ok @max-[699px]:h-3 @max-[699px]:border-l @min-[700px]:w-6 @min-[700px]:border-t" /> : (
    <svg viewBox="0 0 36 20" width={36} height={20} className="shrink-0 text-warn @max-[699px]:my-2 @max-[699px]:rotate-90" role="img" aria-label="Broken link">
      <path d="M0 10h9l3-5M36 10h-9l-3 5M16 3l1 4M20 17l-1-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
