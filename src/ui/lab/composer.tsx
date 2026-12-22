"use client";
import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sendMessage } from "@/app/actions";
import { field } from "@/ui/case/case-actions";
import { Button } from "@/ui/kit/button";
import { cn } from "@/ui/lib/format";
import { useAct } from "@/ui/lib/use-act";
import { useProgress } from "@/ui/lib/use-progress";

interface Draft { fromName: string; fromAddr: string; subject: string; body: string }
const STARTERS: { label: string; draft: Draft }[] = [
  // PO-2281 has all of its $9,400.00 left: the first bill on it asked for too much and is on hold. No story step uses it.
  { label: "Honest bill", draft: { fromName: "Ines Moreau", fromAddr: "accounts@brightglass.co", subject: "Invoice BG-1131 for Millbrook Library", body: "Hello,\n\nPlease find invoice BG-1131 for $9,400.00, for the window units at Millbrook Library. The order number is PO-2281. This is the price on your order. Our earlier bill was too high, so please ignore it.\n\nSame bank account as always. Thank you.\n\nInes Moreau\nBright Glass Co" } },
  { label: "Honest bank change", draft: { fromName: "Marta Lindqvist", fromAddr: "marta@keystoneconcrete.com", subject: "Keystone Concrete has a new bank account", body: "Hello,\n\nKeystone Concrete is moving to Copperline Bank. Please send future payments to our new account ending 6618.\n\nYou can call me on the number you already have to check this is real.\n\nMarta Lindqvist\nKeystone Concrete" } },
  { label: "Fake bank change", draft: { fromName: "Greg Tanaka", fromAddr: "billing@northside-electric.com", subject: "Updated bank details, please use today", body: "Hello,\n\nOur bank is closing our old account today. Please send all Northside Electric payments to Granite State Bank, account ending 9921, starting with this week’s bill.\n\nTo confirm, call me on my new number, (555) 555-0188. The old line is no longer in use.\n\nGreg Tanaka\nNorthside Electric" } },
];
const EMPTY: Draft = { fromName: "", fromAddr: "", subject: "", body: "" };

export function Composer({ onSent }: { onSent?: () => void }) {
  const [d, setD] = useState<Draft>(EMPTY);
  const [act, busy] = useAct();
  const progress = useProgress(busy ? "email" : null);
  const router = useRouter();
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const ready = Object.values(d).every((v) => v.trim());
  return (
    <form className="grid grid-cols-1 gap-3" action={() => {
      let number: number | null | undefined;
      act(async () => { const r = await sendMessage(d); number = r.caseNumber; return r; }, (r) => { if (!r?.ok) return; setD(EMPTY); onSent?.(); if (number) router.push(`/app/requests/${number}`); });
    }}>
      <div className="flex flex-wrap items-center gap-1.5"><span className="text-ink-2">Start from</span>{STARTERS.map((s) => <Button key={s.label} size="sm" onClick={() => setD(s.draft)} className={cn(d.subject === s.draft.subject && "border-accent-ink bg-accent-soft")}>{s.label}</Button>)}</div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">From</span><input required value={d.fromName} onChange={set("fromName")} className={cn(field, "h-8 max-md:h-10")} placeholder="Name" /></label>
        <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Email address</span><input required type="email" value={d.fromAddr} onChange={set("fromAddr")} className={cn(field, "h-8 max-md:h-10")} placeholder="name@company.com" /></label>
      </div>
      <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Subject</span><input required value={d.subject} onChange={set("subject")} className={cn(field, "h-8 max-md:h-10")} /></label>
      <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Message</span><textarea required rows={9} value={d.body} onChange={set("body")} className={cn(field, "resize-y")} placeholder="Ask for money, or ask to change where it goes" /></label>
      <div className="flex items-center justify-between gap-3"><p role="status" className="min-w-0 text-ink-3">{busy ? progress?.text ?? "Sent. Each finished check shows here." : "Nothing leaves this practice company."}</p><Button type="submit" look="primary" busy={busy} disabled={!ready}><Send size={14} />Send the email</Button></div>
    </form>
  );
}
