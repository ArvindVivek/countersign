"use client";
import { ArrowRight, PhoneCall, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { actAs, approve, receiptCheck, reject, runCase } from "@/app/actions";
import type { CaseView } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { Button, buttonClass } from "@/ui/kit/button";
import { Dialog, Tip } from "@/ui/kit/overlay";
import { money } from "@/ui/lib/format";
import { onForm, useAct } from "@/ui/lib/use-act";
import { useWork } from "@/ui/live/work";
import { useShell } from "@/ui/shell/context";
import { AddNumberDialog } from "./add-number";

/** One obvious next step, and at most one quiet way out. */
export function CaseActions({ data, onLogCall }: { data: CaseView; onLogCall: () => void }) {
  const { shell } = useShell();
  const [act, acting] = useAct();
  const { run, busy: working } = useWork();
  const busy = acting || working;
  const [rejecting, setRejecting] = useState(false);
  const [adding, setAdding] = useState(false);
  const { row, card, payment } = data;
  const me = shell.actingAs.id;
  const open = !["paid", "done", "rejected", "recovering"].includes(row.status);

  if (row.status === "recovering" && payment)
    return <Link href={`/app/payments/${payment.id}`} className={buttonClass("primary")}>Open recovery<ArrowRight size={14} /></Link>;
  if (payment?.state === "sent")
    return <ReceiptButtons paymentId={payment.id} />;
  if (!open) return null;

  const call = data.callContact && data.chain !== undefined && row.status !== "needs_approval" && row.kind !== "bill" && !data.evidence.some((e) => e.recordedCall && data.ruling.counted.includes(e.id));
  const needsNumber = row.status === "needs_call" && !data.callContact;
  const approving = row.status === "needs_approval" && card;
  const callers = new Set(data.evidence.filter((e) => e.recordedCall).map((e) => e.actorId));
  const other = shell.people.find((p) => (p.role === "controller" || p.role === "owner") && !callers.has(p.id) && p.id !== me);
  const label = row.kind === "bill" && row.amountCents > 0 ? `Approve ${money(row.amountCents)}` : "Approve the change";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {approving ? (
        card.canApprove && card.fingerprint ? (
          <Tip text="Approve exactly what the card shows" keys={["A"]}><Button look="primary" data-hotkey="a" busy={busy} onClick={() => run(label, () => approve({ caseId: row.id, cardFingerprint: card.fingerprint! }))}>{label}</Button></Tip>
        ) : other && callers.has(me) ? (
          <Button look="primary" busy={busy} onClick={() => act(() => actAs(other.id))}><Avatar person={other} size={18} />Hand to {other.name} to approve</Button>
        ) : <Button look="primary" disabled>{label}</Button>
      ) : call ? (
        <Tip text="Call the number we already trust, then record what they said" keys={["C"]}><Button look="primary" data-hotkey="c" onClick={onLogCall}><PhoneCall size={14} />{shell.workspace.mode === "demo" ? "Make the call" : "Log the call"}</Button></Tip>
      ) : needsNumber ? (
        <Button look="primary" onClick={() => setAdding(true)}><PhoneCall size={14} />Add a number to call</Button>
      ) : row.status === "ready" ? (
        <Button look="primary" busy={busy} onClick={() => run(row.title, () => runCase(row.id))}>{row.kind === "bill" ? `Release ${money(row.amountCents)}` : "Apply the change"}</Button>
      ) : (
        <Button busy={busy} onClick={() => act(() => runCase(row.id))}><RefreshCw size={14} />Run the checks again</Button>
      )}
      <Button look="quiet" onClick={() => setRejecting(true)}>Reject</Button>
      {needsNumber && <AddNumberDialog data={data} open={adding} onOpenChange={setAdding} />}
      <Dialog open={rejecting} onOpenChange={setRejecting} title="Reject this request?" description="No money moves and nothing on file changes. The reason goes in the journal." className="max-w-md">
        <form onSubmit={onForm((f) => act(() => reject({ caseId: row.id, note: String(f.get("note") ?? "") }), () => setRejecting(false)))} className="grid grid-cols-1 gap-3">
          <label className="grid grid-cols-1 gap-1"><span className="text-ink-2">Why (optional)</span><textarea name="note" rows={3} className={field} /></label>
          <div className="flex justify-end gap-2"><Button onClick={() => setRejecting(false)}>Keep it open</Button><Button type="submit" look="danger" busy={busy}>Reject the request</Button></div>
        </form>
      </Dialog>
    </div>
  );
}

export const field = "w-full rounded-lg border border-line-strong bg-raised px-3 py-2 text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent-ink focus-visible:outline-2 focus-visible:outline-offset-0 max-md:text-[16px]";

export function ReceiptButtons({ paymentId }: { paymentId: string }) {
  const { run, busy } = useWork();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button look="primary" busy={busy} onClick={() => run("Did the money arrive?", () => receiptCheck({ paymentId, outcome: "arrived" }))}>Mark as arrived</Button>
      <Button look="danger" disabled={busy} onClick={() => run("The money never arrived", () => receiptCheck({ paymentId, outcome: "missing" }))}>It never arrived</Button>
    </div>
  );
}
