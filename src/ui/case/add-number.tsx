"use client";
import { useState } from "react";
import { addNumber } from "@/app/actions";
import type { CaseView, PhoneSource } from "@/server/contracts";
import { Button } from "@/ui/kit/button";
import { Dialog } from "@/ui/kit/overlay";
import { onForm, useAct } from "@/ui/lib/use-act";
import { field } from "./case-actions";

const SOURCES: { id: PhoneSource; label: string }[] = [
  { id: "license_list", label: "State license list" }, { id: "directory", label: "Public directory" },
  { id: "contract", label: "Signed contract" }, { id: "in_person", label: "Given in person" },
];

/** For a vendor we hold no trusted number for. One person finds it, another person calls it. */
export function AddNumberDialog({ data, open, onOpenChange }: { data: CaseView; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [source, setSource] = useState<PhoneSource>("license_list");
  const [act, busy] = useAct();
  const save = (f: FormData) => act(() => addNumber({ caseId: data.row.id, phone: String(f.get("phone") ?? ""), source, where: String(f.get("where") ?? "") || undefined }), (r) => { if (r?.ok) onOpenChange(false); });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add a number you found" description={`We have no phone number for ${data.row.vendorName} that we trust. Find one somewhere the sender does not control.`} className="max-w-md">
      <form onSubmit={onForm(save)} className="grid grid-cols-1 gap-4">
        <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Phone number</span><input name="phone" type="tel" required maxLength={40} className={field} placeholder="(555) 555-0100" /></label>
        <fieldset>
          <legend className="mb-1 text-ink-2">Where you found it</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {SOURCES.filter((s) => data.row.kind !== "new_vendor" || s.id !== "in_person").map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-line-strong px-3 py-2 has-checked:border-accent-ink has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-accent-ink max-md:min-h-10">
                <input type="radio" name="source" value={s.id} checked={source === s.id} onChange={() => setSource(s.id)} className="sr-only" />{s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Link or page (optional)</span><input name="where" maxLength={300} className={field} /></label>
        <p className="text-xs text-ink-3">Someone else has to look the number up there too, and make the call.</p>
        <div className="flex justify-end gap-2"><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save the number</Button></div>
      </form>
    </Dialog>
  );
}
