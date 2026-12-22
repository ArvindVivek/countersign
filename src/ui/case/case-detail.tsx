"use client";
import { Maximize2, PhoneOff, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Tabs } from "radix-ui";
import { useEffect, useState, type ReactNode } from "react";
import { traceChain } from "@/core/chain";
import type { CaseView, LiveCall } from "@/server/contracts";
import { ContactChain } from "@/ui/chain/contact-chain";
import { Avatar, Mark, Section, Tile } from "@/ui/kit/bits";
import { Tip } from "@/ui/kit/overlay";
import { cn, fullTime, money, phone, time } from "@/ui/lib/format";
import { KIND, STATUS } from "@/ui/lib/meta";
import { CallCard } from "@/ui/live/call";
import { ProofBench, RulingCard, useWhatIf } from "@/ui/proof/proof-bench";
import { useShell, type ShellData } from "@/ui/shell/context";
import { ApprovalCard } from "./approval-card";
import { CaseActions } from "./case-actions";
import { LogCallDialog } from "./log-call";
import { MessageView } from "./message";
import { Timeline } from "./timeline";

type TabId = "proof" | "calls" | "email" | "card" | "contacts" | "activity";

export function CaseDetail({ data, pane }: { data: CaseView; pane?: boolean }) {
  const { shell } = useShell();
  const [calling, setCalling] = useState(false);
  const query = useSearchParams(), asked = query.get("tab") as TabId | null;
  // The tab lives in the address, so a link to one always opens it, even after another was picked by hand.
  const picked = asked;
  const pick = (tab: TabId) => { const q = new URLSearchParams(query); q.set("tab", tab); q.delete("play"); window.history.replaceState(null, "", `?${q}`); };
  const [replay, setReplay] = useState(0);
  const what = useWhatIf(data);
  const { row } = data;
  useEffect(() => {
    // Actions hand back ids; people should see and share the short number.
    if (!pane && /^\/app\/requests\/[^/]*\D/.test(location.pathname)) window.history.replaceState(null, "", `/app/requests/${row.number}`);
  }, [pane, row.number]);
  const calls = callsOf(data, shell);
  const canCall = !!data.callContact && !["paid", "done", "rejected", "recovering"].includes(row.status);
  const owned = data.contacts.filter((c) => data.claim.factKey.startsWith(c.ownerId));
  const tabs: { id: TabId; label: string; show: boolean }[] = [
    { id: "proof", label: "Proof", show: !data.duplicateOf }, { id: "card", label: "Where it goes", show: !!data.card }, { id: "calls", label: calls.length > 1 ? "Calls" : "Call", show: calls.length > 0 }, { id: "email", label: "Email", show: !!data.message },
    { id: "contacts", label: "Contacts", show: owned.length > 0 }, { id: "activity", label: "Activity", show: true },
  ];
  const open = tabs.filter((t) => t.show);
  // Whoever approves should be looking at what they approve.
  const first: TabId = row.status === "needs_approval" && data.card ? "card" : open[0].id;
  const tab = picked && open.some((t) => t.id === picked) ? picked : first;
  return (
    <div className={cn("@container px-4 py-6 md:px-8", !pane && "mx-auto max-w-[1280px]")}>
      <div className={cn("grid gap-x-8 gap-y-6", !pane && "@min-[980px]:grid-cols-[minmax(0,1fr)_256px]")}>
        <article className="min-w-0">
          <header className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="flex min-w-0 flex-1 basis-80 gap-4">
              <Tile icon={KIND[row.kind].icon} size={44} className="rounded-xl max-sm:hidden" />
              <div className="min-w-0">
                <p className="text-ink-3">{KIND[row.kind].label} <span className="num">{row.number}</span></p>
                <h1 className="text-2xl font-semibold tracking-tight break-words">{row.title}</h1>
                {row.amountCents > 0 && !row.title.includes("$") && <p className="mt-1 text-lg text-ink-2 tabular-nums">{money(row.amountCents)}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <CaseActions data={data} onLogCall={() => setCalling(true)} />
              {pane && <Tip text="Open the full page" keys={["↵"]}><Link href={`/app/requests/${row.number}`} aria-label="Open the full page" className="grid size-9 place-items-center rounded-md text-ink-3 hover:bg-hover hover:text-ink"><Maximize2 size={14} /></Link></Tip>}
            </div>
          </header>
          {data.duplicateOf
            ? <p className="card px-5 py-4 text-base">We already paid this bill in <Link href={`/app/requests/${data.duplicateOf}`} className="text-accent-ink hover:underline">request {data.duplicateOf}</Link>, so there is nothing to prove or pay here.</p>
            : <div data-tour="ruling"><RulingCard data={data} what={what} /></div>}
          <Tabs.Root value={tab} onValueChange={(v) => pick(v as TabId)} className="mt-6">
            <Tabs.List aria-label="Request details" className="quiet-scroll mb-5 flex gap-1 overflow-x-auto border-b border-line">
              {open.map((t) => (
                <Tabs.Trigger key={t.id} value={t.id} className="relative h-10 shrink-0 px-3 font-medium text-ink-3 transition-colors outline-offset-[-3px] hover:text-ink data-[state=active]:text-ink">
                  {t.label}{t.id === tab && <motion.i layoutId={`tab-${row.id}`} transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" />}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Tabs.Content value="proof" data-tour="proof"><ProofBench data={data} what={what} onLogCall={canCall ? () => setCalling(true) : undefined} /></Tabs.Content>
            {data.card && <Tabs.Content value="card"><ApprovalCard card={data.card} row={row} /></Tabs.Content>}
            {data.message && <Tabs.Content value="email"><MessageView message={data.message} /></Tabs.Content>}
            {calls.length > 0 && <Tabs.Content value="calls" data-tour="calls" className="grid gap-4 @min-[760px]:grid-cols-2">{calls.map((c, i) => <div key={`${i}-${i === calls.length - 1 ? replay : 0}`} className="card grid content-start justify-items-center p-5 md:p-6"><CallCard call={c} live={i === calls.length - 1 && (replay > 0 || query.get("play") === "1")} /></div>)}</Tabs.Content>}
            <Tabs.Content value="contacts"><Section title={`How we know ${row.vendorName}`} note="A new contact counts only if an older one confirmed it."><ContactChain contacts={owned} callId={data.callContact?.id} /></Section></Tabs.Content>
            <Tabs.Content value="activity" className="grid gap-4">
              {data.gate.length > 0 && <Section title="Payment gateway"><GateList data={data} /></Section>}
              <Section title="Activity" note={data.summary}><Timeline entries={data.timeline} people={shell.people} /></Section>
            </Tabs.Content>
          </Tabs.Root>
        </article>
        <aside className={cn("min-w-0", !pane && "@min-[980px]:sticky @min-[980px]:top-6 @min-[980px]:self-start")}><Facts data={data} wide={pane} /></aside>
      </div>
      <LogCallDialog key={`${row.id}-${calling}`} data={data} open={calling} onOpenChange={setCalling} onDone={shell.workspace.mode === "demo" ? () => { pick("calls"); setReplay((n) => n + 1); } : undefined} />
    </div>
  );
}

/** The calls on this request, ready to read. Only a practice company has simulated ones. */
function callsOf(data: CaseView, shell: ShellData["shell"]): LiveCall[] {
  if (shell.workspace.mode !== "demo") return [];
  const account = data.card?.goesTo?.account.last4 ?? data.message?.read?.accountLast4 ?? null;
  return data.evidence.filter((e) => e.kind === "phone_call").flatMap((e) => {
    const to = data.contacts.find((c) => c.id === e.contactId);
    if (!to) return [];
    return [{
      callerName: shell.people.find((p) => p.id === e.actorId)?.name ?? "A colleague", calleeName: to.label.split(",")[0], number: to.value, vendorName: data.row.vendorName, kind: data.row.kind,
      outcome: e.result === "nothing" ? "no_answer" as const : e.result, trusted: traceChain(to.id, data.contacts).unbroken, last4: account, amountCents: data.row.amountCents,
    }];
  });
}

/** One email can hold a bill and a new bank account. Each gets its own request, so each page points to the other. */
function Related({ data }: { data: CaseView }) {
  if (!data.related.length) return null;
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-ink-3">From the same email</h2>
      <ul className="grid grid-cols-1 gap-2">
        {data.related.map((r) => { const s = STATUS[r.status]; return (
          <li key={r.number}><Link href={`/app/requests/${r.number}`} className="-mx-2 flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover">
            <Tile icon={KIND[r.kind].icon} size={28} />
            <span className="min-w-0"><span className="block font-medium">{KIND[r.kind].label} {r.number}</span>
              {r.paid ? <span className="block text-xs text-ink-2">Paid {money(r.paid.amountCents)} to the account ending {r.paid.last4}</span> : <Mark icon={s.icon} tone={s.tone} className="text-xs">{s.label}</Mark>}</span>
          </Link></li>); })}
      </ul>
    </div>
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

function Facts({ data, wide }: { data: CaseView; wide?: boolean }) {
  const { row } = data;
  const s = STATUS[row.status];
  const vendorId = data.contacts.find((c) => data.claim.factKey.startsWith(c.ownerId))?.ownerId;
  const items: [string, ReactNode][] = [
    ["Status", <Mark key="s" icon={s.icon} tone={s.tone}>{s.label}</Mark>],
    [row.kind === "payroll_change" ? "Employee" : "Vendor", vendorId?.includes("ven_") ? <Link key="v" href={`/app/vendors/${vendorId}`} className="break-words hover:underline">{row.vendorName}</Link> : <span key="v">{row.vendorName}</span>],
    ...(data.message?.read?.orderNumber ? [["Order", <span key="o" className="num">{data.message.read.orderNumber}</span>] as [string, ReactNode]] : []),
    ["Assigned to", row.assignee ? <span key="p" className="flex items-center gap-1.5"><Avatar person={row.assignee} size={18} />{row.assignee.name}</span> : <span key="p" className="text-ink-3">Nobody yet</span>],
    ["Opened", time(row.openedAt)],
  ];
  const wrongNumber = data.phoneInMessage && data.callContact && phone(data.phoneInMessage) !== phone(data.callContact.value);
  return (
    <div className={cn("grid grid-cols-1 items-start gap-3", !wide && "@min-[560px]:grid-cols-2 @min-[980px]:grid-cols-1")}>
      <dl className="card grid grid-cols-1 gap-2.5 p-4">{items.map(([k, v]) => <div key={k} className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-2"><dt className="text-ink-3">{k}</dt><dd className="min-w-0">{v}</dd></div>)}</dl>
      <Related data={data} />
      {(data.signals.length > 0 || wrongNumber) && (
        <div className="card p-4">
          <h2 className="mb-2 text-ink-3">Reasons to look harder</h2>
          <ul className="grid gap-2.5">
            {data.signals.map((g, i) => <li key={i} className="flex gap-2"><TriangleAlert size={14} className="mt-[3px] text-warn" /><span className="min-w-0"><details><summary className="font-medium hover:underline">{g.label}</summary><span className="block text-xs break-words text-ink-2">{g.detail}</span></details></span></li>)}
            {wrongNumber && <li className="flex gap-2"><PhoneOff size={14} className="mt-[3px] text-warn" /><span className="min-w-0"><span className="block font-medium">Don’t call <span className="whitespace-nowrap">{phone(data.phoneInMessage!)}</span></span><span className="block text-xs text-ink-2">The sender gave us that number.</span></span></li>}
          </ul>
        </div>
      )}
    </div>
  );
}
