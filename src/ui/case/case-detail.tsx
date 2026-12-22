"use client";
import { Maximize2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { CaseView } from "@/server/contracts";
import { ContactChain } from "@/ui/chain/contact-chain";
import { Avatar, Mark, Section } from "@/ui/kit/bits";
import { Tip } from "@/ui/kit/overlay";
import { cn, fullTime, money, phone } from "@/ui/lib/format";
import { KIND, STATUS, rulingLook } from "@/ui/lib/meta";
import { ProofBench } from "@/ui/proof/proof-bench";
import { useShell } from "@/ui/shell/context";
import { ApprovalCard } from "./approval-card";
import { CaseActions } from "./case-actions";
import { LogCallDialog } from "./log-call";
import { MessageView } from "./message";
import { Timeline } from "./timeline";

export function CaseDetail({ data, pane }: { data: CaseView; pane?: boolean }) {
  const { shell } = useShell();
  const [calling, setCalling] = useState(false);
  const { row } = data;
  const Kind = KIND[row.kind].icon;
  useEffect(() => {
    // Actions hand back ids; people should see and share the short number.
    if (!pane && /^\/app\/requests\/[^/]*\D/.test(location.pathname)) window.history.replaceState(null, "", `/app/requests/${row.number}`);
  }, [pane, row.number]);
  const canCall = !!data.callContact && !["paid", "done", "rejected", "recovering"].includes(row.status);
  const caseId = row.id;
  const owned = data.contacts.filter((c) => data.claim.factKey.startsWith(c.ownerId));
  return (
    <div className={cn("@container", !pane && "min-h-full max-w-[1320px]")}>
      <div className={cn("grid min-h-full", !pane && "@min-[980px]:grid-cols-[minmax(0,1fr)_248px]")}>
        <article className="min-w-0 px-4 pb-8 md:px-6">
          <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-80">
              <p className="flex items-center gap-1.5 text-ink-3"><Kind size={14} />{KIND[row.kind].label} <span className="num">{row.number}</span></p>
              <h1 className="text-xl font-semibold tracking-tight break-words">{row.title}</h1>
              <p className="text-ink-2">{data.summary ?? row.nextStep}</p>
            </div>
            <div className="flex items-center gap-1">
              <CaseActions data={data} onLogCall={() => setCalling(true)} />
              {pane && <Tip text="Open the full page" keys={["↵"]}><Link href={`/app/requests/${row.number}`} aria-label="Open the full page" className="grid size-8 place-items-center rounded-md text-ink-3 hover:bg-hover hover:text-ink"><Maximize2 size={14} /></Link></Tip>}
            </div>
          </header>
          <Related data={data} />
          {data.duplicateOf
            ? <p className="rounded-lg border border-line-strong px-4 py-3">We already paid this bill in <Link href={`/app/requests/${data.duplicateOf}`} className="text-accent-ink hover:underline">request {data.duplicateOf}</Link>, so there is nothing to prove or pay here.</p>
            : <ProofBench key={caseId} data={data} onLogCall={canCall ? () => setCalling(true) : undefined} />}
          {/* The ruling and its lanes come first; the plain facts can wait a scroll. */}
          <div className={cn("mt-6 border-t border-line pt-5", !pane && "@min-[980px]:hidden")}><Facts data={data} inline /></div>
          <div className="mt-6">
            {owned.length > 0 && <Section title={`How we know ${row.vendorName}`} note="A new contact only counts if we confirmed it through one we already trusted."><ContactChain contacts={owned} callId={data.callContact?.id} /></Section>}
            {data.card && <Section title="Where the money would go" note="Worked out on a copy of the books, not from what the email says."><ApprovalCard card={data.card} row={row} /></Section>}
            {data.message && <Section title="What they sent"><MessageView message={data.message} /></Section>}
            {data.gate.length > 0 && <Section title="Calls to the payment gateway"><GateList data={data} /></Section>}
            <Section title="Activity"><Timeline entries={data.timeline} people={shell.people} /></Section>
          </div>
        </article>
        {!pane && <aside className="hidden border-l border-line px-4 py-5 @min-[980px]:block"><div className="sticky top-5"><Facts data={data} /></div></aside>}
      </div>
      <LogCallDialog key={`${caseId}-${calling}`} data={data} open={calling} onOpenChange={setCalling} />
    </div>
  );
}

/** One email can hold a bill and a new bank account. Each gets its own request, so each page points to the other. */
function Related({ data }: { data: CaseView }) {
  if (!data.related.length) return null;
  return (
    <ul aria-label="From the same email" className="mb-4 grid grid-cols-1 gap-1 rounded-lg border border-line px-4 py-2.5">
      {data.related.map((r) => { const s = STATUS[r.status]; return (
        <li key={r.number} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="text-ink-3">From the same email</span>
          <Link href={`/app/requests/${r.number}`} className="min-w-0 break-words text-accent-ink hover:underline">{KIND[r.kind].label} {r.number}</Link>
          {r.paid ? <span>Paid <span className="num">{money(r.paid.amountCents)}</span> to the account ending <span className="num">{r.paid.last4}</span></span> : <Mark icon={s.icon} tone={s.tone}>{s.label}</Mark>}
        </li>); })}
    </ul>
  );
}

function GateList({ data }: { data: CaseView }) {
  return (
    <ul className="grid grid-cols-1 gap-1.5">
      {data.gate.map((g) => (
        <li key={g.id} className="flex items-start gap-3">
          <span className={cn("w-16 shrink-0", g.decision === "allowed" ? "text-ok" : "text-bad")}>{g.decision === "allowed" ? "Allowed" : g.decision === "blocked" ? "Blocked" : "Failed"}</span>
          <span className="min-w-0 flex-1 break-words">{g.message}</span><time className="shrink-0 text-xs leading-5 text-ink-3">{fullTime(g.at)}</time>
        </li>
      ))}
    </ul>
  );
}

function Facts({ data, inline }: { data: CaseView; inline?: boolean }) {
  const { row } = data;
  const s = STATUS[row.status], look = rulingLook(data.ruling);
  const vendorId = data.contacts.find((c) => data.claim.factKey.startsWith(c.ownerId))?.ownerId;
  const items: [string, ReactNode][] = [
    ["Status", <Mark key="s" icon={s.icon} tone={s.tone}>{s.label}</Mark>],
    ["Ruling", <Mark key="r" icon={look.icon} tone={look.tone}>{look.label}</Mark>],
    ...(row.amountCents > 0 ? [["Amount", <span key="a" className="num">{money(row.amountCents)}</span>] as [string, ReactNode]] : []),
    [row.kind === "payroll_change" ? "Employee" : "Vendor", vendorId?.includes("ven_") ? <Link key="v" href={`/app/vendors/${vendorId}`} className="break-words hover:underline">{row.vendorName}</Link> : <span key="v">{row.vendorName}</span>],
    ...(data.message?.read?.orderNumber ? [["Order", <span key="o" className="num">{data.message.read.orderNumber}</span>] as [string, ReactNode]] : []),
    ["Assigned to", row.assignee ? <span key="p" className="flex items-center gap-1.5"><Avatar person={row.assignee} size={18} />{row.assignee.name}</span> : <span key="p" className="text-ink-3">Nobody yet</span>],
    ["Opened", fullTime(row.openedAt)],
  ];
  return (
    <>
      <dl className={inline ? "grid grid-cols-2 gap-x-6 gap-y-2 @min-[560px]:grid-cols-3 @min-[660px]:grid-cols-5" : "grid grid-cols-1 gap-2.5"}>
        {items.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-ink-3">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
      </dl>
      {data.signals.length > 0 && (
        <div className={cn("border-t border-line pt-3", inline ? "mt-3" : "mt-4")}>
          <h2 className="text-xs text-ink-3">Reasons to look harder</h2>
          <ul className="mt-1 grid gap-2">{data.signals.map((g, i) => <li key={i} className="flex gap-1.5"><TriangleAlert size={14} className="mt-[3px] text-warn" /><span className="min-w-0"><span className="block">{g.label}</span><span className="block text-xs break-words text-ink-2">{g.detail}</span></span></li>)}</ul>
        </div>
      )}
      {!inline && data.phoneInMessage && data.callContact && phone(data.phoneInMessage) !== phone(data.callContact.value) && (
        <p className="mt-4 border-t border-line pt-3 text-xs text-ink-2">The email asks you to call <span className="num whitespace-nowrap">{phone(data.phoneInMessage)}</span>. That number came from the sender, so a call there proves nothing.</p>
      )}
    </>
  );
}
