"use client";
import { Ban, Check, PhoneCall, PhoneMissed, X } from "lucide-react";
import { useState } from "react";
import { actAs, logCall } from "@/app/actions";
import type { CaseView } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { Dialog } from "@/ui/kit/overlay";
import { dayYear, phone } from "@/ui/lib/format";
import { onForm } from "@/ui/lib/use-act";
import { useWork } from "@/ui/live/work";
import { useShell } from "@/ui/shell/context";
import { field } from "./case-actions";

type Outcome = "confirmed" | "denied" | "no_answer";
const OUTCOMES: { id: Outcome; label: string; icon: typeof Check; tone: string }[] = [
  { id: "confirmed", label: "Yes, it was us", icon: Check, tone: "text-ok" },
  { id: "denied", label: "No, it wasn’t", icon: X, tone: "text-bad" },
  { id: "no_answer", label: "No answer", icon: PhoneMissed, tone: "text-ink-3" },
];

export function LogCallDialog({ data, open, onOpenChange, onDone }: { data: CaseView; open: boolean; onOpenChange: (v: boolean) => void; onDone?: () => void }) {
  const { shell } = useShell();
  const requester = data.claim.requesterId;
  const foundBy = (data.evidence.find((e) => e.kind === "listing" && e.contactId === data.callContact?.id)?.actorId) ?? data.timeline.find((e) => e.type === "number_added")?.actor;
  const able = shell.people.filter((p) => p.id !== requester && p.id !== foundBy);
  // The approver should stay free, so payables is the natural first choice.
  const [caller, setCaller] = useState((able.find((p) => p.role === "payables") ?? able[0])?.id ?? "");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [checked, setChecked] = useState(false);
  const { run } = useWork();
  const c = data.callContact;
  if (!c) return null;
  const bad = data.phoneInMessage && phone(data.phoneInMessage) !== phone(c.value) ? data.phoneInMessage : null;
  const me = shell.actingAs.id, practice = shell.workspace.mode === "demo", name = c.label.split(",")[0];
  // The server records whoever is acting as the caller, so step into their place for this one entry and back.
  const save = async (note: string) => {
    if (caller !== me) await actAs(caller);
    const entry = { caseId: data.row.id, contactId: c.id, outcome: outcome!, note: note || undefined, checkedSource: foundBy ? checked : undefined };
    try { return await logCall(entry); }
    finally { if (caller !== me) await actAs(me); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={practice ? `Call ${name}` : "Log the call"} description={practice ? "This call is simulated. You decide what they say." : `Ask ${data.row.vendorName}: did you send this request?`}>
      <form onSubmit={onForm((f) => { if (!outcome) return; const note = String(f.get("note") ?? ""); onOpenChange(false); run(practice ? `Calling ${name}` : "Saving the call", () => save(note), onDone); })} className="grid grid-cols-1 gap-4">
        <div className="rounded-lg border-2 border-ok px-4 py-3">
          <p className="text-ink-2">Call this number</p>
          <a href={`tel:${c.value}`} className="text-2xl font-semibold tracking-tight tabular-nums hover:underline">{phone(c.value)}</a>
          <p className="text-ink-2">{c.label}. On file since {dayYear(c.validFrom)}.</p>
        </div>
        {bad && (
          <p className="flex items-start gap-2 text-bad"><Ban size={16} className="mt-0.5" /><span><s className="tabular-nums">{phone(bad)}</s> <span className="font-medium">Do not use. It came from the sender.</span></span></p>
        )}
        {data.row.kind === "contact_change" && <p className="text-ink-2">Read them every new detail: <span className="font-medium break-words text-ink">{data.row.title}</span></p>}
        {foundBy && (
          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-line-strong px-3 py-2 has-checked:border-accent-ink has-checked:bg-accent-soft max-md:min-h-10">
            <input type="checkbox" required checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-accent-ink" />
            <span>I looked this number up there myself<span className="block text-xs text-ink-3">{shell.people.find((p) => p.id === foundBy)?.name ?? "Someone here"} added it. Two people have to find the same number.</span></span>
          </label>
        )}
        <fieldset>
          <legend className="mb-1 text-ink-2">Who called</legend>
          <div className="flex flex-wrap gap-1.5">
            {able.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong py-1 pr-2.5 pl-1.5 has-checked:border-accent-ink has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-accent-ink max-md:min-h-10">
                <input type="radio" name="caller" value={p.id} checked={caller === p.id} onChange={() => setCaller(p.id)} className="sr-only" /><Avatar person={p} size={18} />{p.name}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-ink-3">Whoever calls can’t approve the same request.</p>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-ink-2">{practice ? "What they say" : "What happened"}</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {OUTCOMES.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-line-strong px-3 py-2 has-checked:border-accent-ink has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-accent-ink max-md:min-h-10">
                <input type="radio" name="outcome" value={o.id} checked={outcome === o.id} onChange={() => setOutcome(o.id)} className="sr-only" /><o.icon size={14} className={o.tone} />{o.label}
              </label>
            ))}
          </div>
        </fieldset>
        {!practice && <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">What they said (optional)</span><textarea name="note" rows={2} className={field} placeholder="For example: we have not changed banks" /></label>}
        <div className="flex justify-end gap-2"><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" look="primary" disabled={!outcome || (!!foundBy && !checked)}>{practice ? <><PhoneCall size={14} />Start the call</> : "Log the call"}</Button></div>
      </form>
    </Dialog>
  );
}
